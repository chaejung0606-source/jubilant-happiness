import { NextResponse, type NextRequest } from "next/server";

// 라벨 QR 단축 딥링크: /l?c=<관리번호> → /loans?code=<관리번호>
// QR 문자열을 짧게 유지해 작은 라벨에서도 스캔이 잘 되도록 한다.
export function GET(req: NextRequest) {
  const c = req.nextUrl.searchParams.get("c") || "";
  const url = req.nextUrl.clone();
  url.pathname = "/loans";
  url.search = c ? `?code=${encodeURIComponent(c)}` : "";
  return NextResponse.redirect(url);
}
