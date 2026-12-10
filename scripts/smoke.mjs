// 배포 전 스모크 QA — 프로덕션 서버를 띄워 모든 화면이 200으로 뜨고
// 치명 에러 마커가 없는지 확인한다. (npm run build 이후 실행)
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";

const PORT = Number(process.env.SMOKE_PORT || 3999);
const BASE = `http://127.0.0.1:${PORT}`;
const ROUTES = ["/", "/assets", "/assets/labels", "/reconcile", "/loans", "/consumables", "/promo", "/settings"];
const ERR = /Application error|Internal Server Error|__next_error__|TypeError:|ReferenceError:/i;

// 로그인 게이트를 통과하도록 admin 세션 쿠키를 만든다(앱의 서명 방식과 동일: HMAC-SHA256).
const SECRET = process.env.AUTH_SECRET || "coss-dev-secret-change-in-prod";
const b64url = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function adminCookie() {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const payload = { u: "smoke-admin", r: "admin", exp: Date.now() + 3600000 };
  const data = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return `coss_session=${data}.${b64url(new Uint8Array(sig))}`;
}

const isWin = process.platform === "win32";
const bin = path.join("node_modules", ".bin", isWin ? "next.cmd" : "next");
const server = spawn(bin, ["start", "-p", String(PORT)], { stdio: "ignore", shell: isWin });

let failed = 0;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + "/"); if (r.ok) { ready = true; break; } } catch { /* 대기 */ }
    await sleep(500);
  }
  if (!ready) { console.error("FAIL  서버가 뜨지 않음"); process.exit(1); }

  const Cookie = await adminCookie();
  // 1) 미인증은 로그인으로 리다이렉트되는지(게이트 동작 확인)
  {
    const res = await fetch(BASE + "/assets", { redirect: "manual" });
    const gated = res.status >= 300 && res.status < 400 && (res.headers.get("location") || "").includes("/login");
    console.log(`${gated ? "PASS" : "FAIL"}  ${"(미인증→로그인)".padEnd(14)} HTTP ${res.status}`);
    if (!gated) failed++;
  }
  // 2) 로그인 상태에서 각 화면이 200 + 에러마커 없이 뜨는지(리다이렉트면 실패)
  for (const route of ROUTES) {
    let ok = false, note = "";
    try {
      const res = await fetch(BASE + route, { headers: { Cookie }, redirect: "manual" });
      const body = res.status === 200 ? await res.text() : "";
      const bad = ERR.test(body);
      ok = res.status === 200 && !bad;
      note = `HTTP ${res.status}${bad ? " +에러마커" : ""}${res.status >= 300 && res.status < 400 ? ` →${res.headers.get("location")}` : ""}`;
    } catch (e) {
      note = String(e);
    }
    console.log(`${ok ? "PASS" : "FAIL"}  ${route.padEnd(14)} ${note}`);
    if (!ok) failed++;
  }
} finally {
  server.kill("SIGTERM");
}

const total = ROUTES.length + 1; // 라우트 + 미인증 게이트 체크
console.log(`\n스모크: ${total - failed}/${total} PASS`);
process.exit(failed ? 1 : 0);
