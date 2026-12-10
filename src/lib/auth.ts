// 로그인 검증(서버 전용). 시트 accounts 탭 조회 + scrypt 비교.
// 부트스트랩: 시트에 '관리자' 계정이 아직 없거나 accounts 탭을 못 읽으면
//   기본 관리자(기본 admin/admin1234, env SEED_ADMIN_USER·SEED_ADMIN_PW 로 변경)로 로그인 허용
//   → 최초 잠김(lockout) 방지. 실제 관리자 계정을 만들면 기본값은 자동 비활성.
import { sheetGet, sheetsConfigured } from "@/server/sheets";
import { verifyPassword } from "@/lib/password";
import { normRole, type Role } from "@/lib/roles";

export interface LoginResult { username: string; role: Role }

export async function verifyLogin(username: string, password: string): Promise<LoginResult | null> {
  const BOOT_USER = (process.env.SEED_ADMIN_USER || "admin").trim().toLowerCase();
  const BOOT_PW = process.env.SEED_ADMIN_PW || "admin1234";
  const u = username.trim();
  const boot = u.toLowerCase() === BOOT_USER && password === BOOT_PW;

  if (!sheetsConfigured()) {
    // 더미/프리뷰: 기본 관리자만 허용
    return boot ? { username: u || "admin", role: "admin" } : null;
  }

  let rows: Record<string, unknown>[] = [];
  let readable = true;
  try { rows = await sheetGet("accounts"); } catch { readable = false; }

  // 1) 실제 계정 매칭
  const acct = rows.find((r) => String(r.username ?? "").trim().toLowerCase() === u.toLowerCase());
  if (acct && verifyPassword(password, String(acct.password ?? ""))) {
    return { username: String(acct.username), role: normRole(String(acct.role ?? "")) };
  }

  // 2) 부트스트랩 관리자 (관리자 계정이 없거나 탭을 못 읽을 때만)
  const hasAdmin = readable && rows.some((r) => normRole(String(r.role ?? "")) === "admin" && String(r.username ?? "").trim());
  if (!hasAdmin && boot) return { username: "admin", role: "admin" };

  return null;
}
