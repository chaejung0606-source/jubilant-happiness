"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Printer, ArrowLeft, Search, X, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toCsv, downloadCsv } from "@/lib/csv";
import { notebookNo, displayMgmtNo } from "@/lib/notebooks";

type AssetLite = { mgmtNo: string; itemName: string; location?: string; acquiredAt?: string; tagNo?: string };

/** 폼텍 규격 프리셋(공식 mm). 작은 규격일수록 한 장에 많이 뽑혀 효율적. */
type Preset = {
  code: string; name: string;
  labelW: number; labelH: number; cols: number; rows: number; perPage: number;
  marginTop: number; marginLeft: number; colGap: number;
  qr: number; fName: number; fNo: number; fMeta: number; fFund: number;
};
const PRESETS: Record<string, Preset> = {
  "3102": {
    code: "3102", name: "폼텍 3102/3104 · 40칸(가장 작음)",
    labelW: 47, labelH: 26.9, cols: 4, rows: 10, perPage: 40,
    marginTop: 14, marginLeft: 8, colGap: 2,
    qr: 20, fName: 7, fNo: 6.3, fMeta: 5.8, fFund: 4.4,
  },
  "3105": {
    code: "3105", name: "폼텍 3105 · 21칸(큼·글씨 큼)",
    labelW: 63.5, labelH: 38.1, cols: 3, rows: 7, perPage: 21,
    marginTop: 15.8, marginLeft: 8, colGap: 2.5,
    qr: 27, fName: 9, fNo: 8, fMeta: 7, fFund: 5.2,
  },
};

/** 보조금(RISE) 자산 재원 표기 문구 — 연도/과제번호 변경 시 여기만 수정. */
const FUNDING_NOTE =
  "본 장비·기자재는 교육부 및 강원특별자치도의 지역혁신중심 대학지원체계(RISE) 사업비를 받아 구입한 것입니다.";

/** 날짜 문자열 → YYYY.MM.DD. */
function fmtDate(raw?: string): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    const m = raw.match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
    return m ? `${m[1]}.${m[2].padStart(2, "0")}.${m[3].padStart(2, "0")}` : raw.slice(0, 10);
  }
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/** 관리번호 단축 딥링크 → QR(SVG, 벡터·동기 렌더로 인쇄 선명). 크기는 래퍼가 mm로 지정.
 *  logo=true 면 중앙에 사업단 심볼을 삽입(브랜디드 QR). 로고 가림을 견디도록 오류정정 레벨은 Q. */
function QrSvg({ value, logo }: { value: string; logo?: boolean }) {
  const { count, data } = React.useMemo(() => {
    const qr = QRCode.create(value || " ", { errorCorrectionLevel: "Q" });
    return { count: qr.modules.size, data: qr.modules.data as unknown as Uint8Array };
  }, [value]);
  const rects: React.ReactNode[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (data[r * count + c]) rects.push(<rect key={r * count + c} x={c} y={r} width={1} height={1} />);
    }
  }
  // 중앙 로고(모듈 단위). 흰 배경 박스 위에 심볼을 가로세로비 유지해 배치.
  const box = count * 0.30;
  const logoW = count * 0.26;
  const logoH = logoW * (206 / 379);
  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${count} ${count}`} shapeRendering="crispEdges" preserveAspectRatio="xMidYMid meet">
      <rect width={count} height={count} fill="#fff" />
      <g fill="#000">{rects}</g>
      {logo && (
        <>
          <rect x={(count - box) / 2} y={(count - box) / 2} width={box} height={box} rx={box * 0.16} fill="#fff" />
          <image href="/sdu-mark.png" x={(count - logoW) / 2} y={(count - logoH) / 2} width={logoW} height={logoH} preserveAspectRatio="xMidYMid meet" />
        </>
      )}
    </svg>
  );
}

/** 관리번호 [N]… 의 N(일련번호). 숫자만인 경우(노트북 연번)도 그 숫자. 없으면 null. */
function serialOf(mgmtNo: string): number | null {
  const t = (mgmtNo || "").trim();
  const m = t.match(/^\[(\d+)\]/);
  if (m) return parseInt(m[1], 10);
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return null;
}

export function LabelSheet({ assets }: { assets: AssetLite[] }) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [fromNo, setFromNo] = React.useState("");
  const [toNo, setToNo] = React.useState("");
  const [showFund, setShowFund] = React.useState(true);
  const [showLogo, setShowLogo] = React.useState(true);
  const [presetKey, setPresetKey] = React.useState<keyof typeof PRESETS>("3102");
  const P = PRESETS[presetKey];
  // QR 에 담을 사이트 주소(이 라벨을 만든 환경 기준 — 프리뷰/프로덕션 자동).
  const [origin, setOrigin] = React.useState("");
  React.useEffect(() => { try { setOrigin(window.location.origin); } catch { /* noop */ } }, []);
  // QR 값 — 스캔 시 열리는 딥링크(c) + 사업단 전체 관리번호(m) + RFID 태그번호(r).
  // 노트북은 c 가 연번(1~45)이므로 m(전체 관리번호)과 함께 들어가 연번·관리번호·RFID 3종이 모두 담긴다.
  const linkFor = (code: string, mgmtNo?: string, tagNo?: string) => {
    if (!origin) return code;
    let s = `${origin}/l?c=${encodeURIComponent(code)}`;
    if (mgmtNo && mgmtNo !== code) s += `&m=${encodeURIComponent(mgmtNo)}`;
    if (tagNo) s += `&r=${encodeURIComponent(tagNo)}`;
    return s;
  };

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const from = fromNo.trim() ? parseInt(fromNo, 10) : null;
    const to = toNo.trim() ? parseInt(toNo, 10) : null;
    let list = assets.filter((a) => a.mgmtNo);
    if (from !== null || to !== null) {
      list = list.filter((a) => {
        const s = serialOf(a.mgmtNo);          // 관리번호 [N]… 의 N (또는 숫자)
        if (s === null) return false;
        if (from !== null && s < from) return false;
        if (to !== null && s > to) return false;
        return true;
      });
    }
    if (q) list = list.filter((a) => (a.mgmtNo + " " + a.itemName + " " + (a.location ?? "")).toLowerCase().includes(q));
    return list;
  }, [assets, query, fromNo, toNo]);

  const pages = Math.max(1, Math.ceil(rows.length / P.perPage));

  // 폼텍 라벨 프로그램용 데이터(CSV) — 폼텍에서 3102 템플릿에 불러와 QR/텍스트 필드에 매핑.
  function exportFormtec() {
    const headers = ["관리번호", "연번", "품명", "구입연월일", "QR링크", "재원문구"];
    const data = rows.map((a) => ({
      관리번호: a.mgmtNo,
      연번: notebookNo(a.mgmtNo) ?? "",
      품명: a.itemName,
      구입연월일: fmtDate(a.acquiredAt),
      QR링크: linkFor(displayMgmtNo(a.mgmtNo), a.mgmtNo, a.tagNo),
      재원문구: showFund ? FUNDING_NOTE : "",
    }));
    downloadCsv(`폼텍_QR라벨_${rows.length}건.csv`, toCsv(headers, data));
  }

  return (
    <>
      <style>{`
        .ft-sheet {
          display: grid;
          grid-template-columns: repeat(${P.cols}, ${P.labelW}mm);
          column-gap: ${P.colGap}mm;
          row-gap: 0;
          align-content: start;
          width: max-content;
        }
        .ft-label {
          width: ${P.labelW}mm;
          height: ${P.labelH}mm;
          box-sizing: border-box;
          padding: 1.1mm 1.4mm;
          display: flex;
          flex-direction: row;
          align-items: center;
          gap: 1.4mm;
          overflow: hidden;
          break-inside: avoid;
          border: 1px dashed rgba(0,0,0,0.18);
          background: #fff;
          color: #000;
        }
        .ft-qr { width: ${P.qr}mm; height: ${P.qr}mm; flex: 0 0 auto; }
        .ft-info { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center; gap: 0.25mm; }
        .ft-name { font-weight: 700; font-size: ${P.fName}pt; line-height: 1.1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .ft-no { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: ${P.fNo}pt; line-height: 1.12; word-break: break-all; }
        .ft-meta { font-size: ${P.fMeta}pt; line-height: 1.12; color: rgba(0,0,0,0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ft-fund { font-size: ${P.fFund}pt; line-height: 1.12; color: rgba(0,0,0,0.75); border-top: 0.2mm solid rgba(0,0,0,0.22); padding-top: 0.4mm; margin-top: 0.3mm; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }

        @media print {
          @page { size: A4; margin: ${P.marginTop}mm 0mm 0mm ${P.marginLeft}mm; }
          html, body { background: #fff !important; }
          aside, header { display: none !important; }
          main, main > div { max-width: none !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          .no-print { display: none !important; }
          .ft-scroll { overflow: visible !important; padding: 0 !important; }
          .ft-label { border: none !important; }
        }
      `}</style>

      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => router.push("/assets")}><ArrowLeft className="h-4 w-4" /> 자산으로</Button>
        <div className="relative min-w-[160px] flex-1 sm:max-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="관리번호·품명·장소로 필터" />
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs text-muted-foreground ring-1 ring-black/[0.06]">
          <span>번호</span>
          <Input type="number" value={fromNo} onChange={(e) => setFromNo(e.target.value)} placeholder="시작" className="h-8 w-16" inputMode="numeric" />
          <span>~</span>
          <Input type="number" value={toNo} onChange={(e) => setToNo(e.target.value)} placeholder="끝" className="h-8 w-16" inputMode="numeric" />
          {(fromNo || toNo) && <button type="button" onClick={() => { setFromNo(""); setToNo(""); }} className="ml-0.5 rounded p-0.5 hover:bg-accent" title="범위 해제"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="flex items-center gap-1.5">
          {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => (
            <button key={k} onClick={() => setPresetKey(k)}
              className={"rounded-full px-3 py-1.5 text-xs font-medium " + (presetKey === k ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-black/[0.06] text-muted-foreground hover:bg-accent")}>
              {PRESETS[k].name}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground ring-1 ring-black/[0.06]">
          <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />
          QR 로고
        </label>
        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground ring-1 ring-black/[0.06]">
          <input type="checkbox" checked={showFund} onChange={(e) => setShowFund(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />
          재원문구 포함
        </label>
        <span className="text-sm text-muted-foreground">{rows.length}건 · {pages}장</span>
        <Button variant="outline" size="sm" className="ml-auto" onClick={exportFormtec} disabled={rows.length === 0}><Download className="h-4 w-4" /> 폼텍 CSV</Button>
        <Button size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> 인쇄</Button>
      </div>

      <p className="no-print mb-4 text-xs leading-relaxed text-muted-foreground">
        <b className="text-foreground">{P.name}</b> (라벨 {P.labelW}×{P.labelH}mm) 규격에 맞춘 레이아웃입니다. 인쇄 대화상자에서 용지 <b className="text-foreground">A4</b>,
        배율 <b className="text-foreground">100%(맞춤 없음)</b>, 여백 <b className="text-foreground">없음</b>으로 설정하고, 먼저 일반 용지에 1장 시험 출력해 칸이 맞는지 대조하세요(미세 오차는 프린터 여백조정으로 보정).
        각 QR은 <b className="text-foreground">대여·반납 단축 링크(/l)</b>라, 휴대폰 기본 카메라로 찍으면 앱을 거치지 않고 해당 자산의 대여·반납 화면이 바로 열립니다.
      </p>

      <div className="ft-scroll overflow-x-auto pb-2">
        <div id="label-print-area" className="ft-sheet">
          {rows.map((a, i) => {
            const meta = fmtDate(a.acquiredAt);
            const code = displayMgmtNo(a.mgmtNo); // 노트북이면 연번, 그 외는 관리번호 그대로
            return (
              <div key={(a.mgmtNo || i) + ""} className="ft-label">
                <div className="ft-qr"><QrSvg value={linkFor(code, a.mgmtNo, a.tagNo)} logo={showLogo} /></div>
                <div className="ft-info">
                  <div className="ft-name">{a.itemName || "-"}</div>
                  <div className="ft-no">{code}</div>
                  {meta && <div className="ft-meta">{meta}</div>}
                  {showFund && <div className="ft-fund">{FUNDING_NOTE}</div>}
                </div>
              </div>
            );
          })}
          {rows.length === 0 && <p className="py-10 text-center text-muted-foreground">인쇄할 자산이 없습니다.</p>}
        </div>
      </div>
    </>
  );
}
