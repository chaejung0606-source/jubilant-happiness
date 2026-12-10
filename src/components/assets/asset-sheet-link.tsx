import Link from "next/link";
import { Sheet, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

/** 자산 헤더의 구글시트 바로가기.
 * 주소는 연결된 시트에서 자동으로 받는다(Apps Script `meta`) — 코드·화면에 직접 적지 않는다.
 * 주소를 못 받으면(미연동·구버전 Code.gs) 설정 > 데이터 연동 안내로 보낸다. */
export function AssetSheetLink({ url }: { url: string | null }) {
  if (url) {
    return (
      <Button asChild variant="outline" size="sm">
        <a href={url} target="_blank" rel="noopener noreferrer" title="자산 구글시트 열기 (새 탭)">
          <Sheet className="h-4 w-4" /> 구글시트 <ExternalLink className="opacity-60" />
        </a>
      </Button>
    );
  }
  // 주소 미확보(meta 미배포·SHEETS_DOC_URL 미설정): 설정으로 안내
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/settings" title="시트 주소를 아직 못 받았습니다 — 설정 > 데이터 연동 참고">
        <Sheet className="h-4 w-4" /> 구글시트
      </Link>
    </Button>
  );
}
