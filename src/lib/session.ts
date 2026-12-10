// 세션 토큰(HMAC 서명). Web Crypto 사용 → Edge 미들웨어·Node 서버 양쪽에서 검증 가능.
import { normRole, type Role } from "@/lib/roles";

const SECRET = process.env.AUTH_SECRET || "coss-dev-secret-change-in-prod";
export const SESSION_COOKIE = "coss_session";

export interface Session { username: string; role: Role }

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(str: string): Uint8Array {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function hmacKey() {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(s: Session, days = 30): Promise<string> {
  const payload = { u: s.username, r: s.role, exp: Date.now() + days * 86400000 };
  const data = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), new TextEncoder().encode(data));
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

export async function verifySession(token?: string | null): Promise<Session | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot < 0) return null;
  const data = token.slice(0, dot), sig = token.slice(dot + 1);
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), unb64url(sig) as unknown as BufferSource, new TextEncoder().encode(data));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64url(data)));
    if (!p.exp || p.exp < Date.now()) return null;
    return { username: String(p.u || ""), role: normRole(String(p.r || "")) };
  } catch {
    return null;
  }
}
