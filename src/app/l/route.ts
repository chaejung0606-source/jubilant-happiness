import { NextResponse, type NextRequest } from "next/server";
import { verifySession, signSession, SESSION_COOKIE } from "@/lib/session";

// 라벨 QR 단축 딥링크: /l?c=<관리번호> → /loans?code=<관리번호>
// QR 문자열을 짧게 유지해 작은 라벨에서도 스캔이 잘 되도록 한다.
// 미로그인으로 스캔해 들어온 경우 로그인 선택 화면을 건너뛰고
// 열린계정(대여·반납) 세션을 자동 발급 → 바로 대여·반납 화면으로 진입.
export async function GET(req: NextRequest) {
  const c = req.nextUrl.searchParams.get("c") || "";
  const url = req.nextUrl.clone();
  url.pathname = "/loans";
  url.search = c ? `?code=${encodeURIComponent(c)}` : "";
  const res = NextResponse.redirect(url);

  const existing = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!existing) {
    const token = await signSession({ username: "대여반납", role: "open" });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86400,
    });
  }
  return res;
}
