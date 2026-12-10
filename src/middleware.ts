import { NextResponse, type NextRequest } from "next/server";
import { verifySession, SESSION_COOKIE } from "@/lib/session";

// 열린계정이 접근 가능한 경로(대여 및 반납)
const OPEN_ALLOWED = ["/loans"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 로그인 페이지는 공개
  if (pathname === "/login") return NextResponse.next();

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // 열린계정은 대여/반납만
  if (session.role === "open" && !OPEN_ALLOWED.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    const url = req.nextUrl.clone();
    url.pathname = "/loans";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// 정적 파일·아이콘·매니페스트·SW 는 제외
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|webmanifest|js|json|txt)$).*)"],
};
