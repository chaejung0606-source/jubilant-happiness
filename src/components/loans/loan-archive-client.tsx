"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2, Loader2, Check, History } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SoftCard } from "@/components/cards/soft-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/form-controls";
import { shortenItemName, parseFlexibleDate } from "@/lib/loan-archive";
import { createArchiveLoansAction, type ArchiveRow } from "@/app/loans/archive/actions";
import type { BorrowerRow } from "@/lib/dummy";

type AssetLite = { mgmtNo: string; itemName: string };
type Row = {
  key: string;
  mgmtNo: string; itemName: string;
  bName: string; bIdNo: string; bPhone: string;
  rDiff: boolean; rName: string; rIdNo: string; rPhone: string;
};

let SEQ = 0;
const emptyRow = (): Row => ({
  key: `r${++SEQ}`, mgmtNo: "", itemName: "",
  bName: "", bIdNo: "", bPhone: "",
  rDiff: false, rName: "", rIdNo: "", rPhone: "",
});

export function LoanArchiveClient({
  assets, borrowers, managers, defaultManager,
}: {
  assets: AssetLite[];
  borrowers: BorrowerRow[];
  managers: string[];
  defaultManager: string;
}) {
  const router = useRouter();

  // 공통값(모든 행 공통 적용)
  const [loanedAt, setLoanedAt] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [manager, setManager] = React.useState(defaultManager);
  const [returnedAt, setReturnedAt] = React.useState("");

  const [rows, setRows] = React.useState<Row[]>(() => [emptyRow(), emptyRow(), emptyRow()]);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [err, setErr] = React.useState("");

  const assetByMgmt = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const a of assets) if (a.mgmtNo) m.set(a.mgmtNo.trim(), a.itemName);
    return m;
  }, [assets]);
  // 대괄호 안 숫자(연번)만 입력해도 인식: "[515]…" → "515" → 자산
  const assetBySerial = React.useMemo(() => {
    const m = new Map<string, AssetLite>();
    for (const a of assets) {
      const mm = (a.mgmtNo || "").trim().match(/^\[(\d+)\]/);
      if (mm && !m.has(mm[1])) m.set(mm[1], a);
    }
    return m;
  }, [assets]);
  const borrowerByName = React.useMemo(() => {
    const m = new Map<string, BorrowerRow>();
    for (const b of borrowers) if (b.name) if (!m.has(b.name.trim())) m.set(b.name.trim(), b);
    return m;
  }, [borrowers]);

  function patch(key: string, up: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...up } : r)));
  }
  // 입력값 → 자산(전체 관리번호 일치, 또는 대괄호 안 숫자=연번). 겹치는 연번 없음(유일).
  function resolveAsset(t: string): AssetLite | null {
    if (!t) return null;
    const it = assetByMgmt.get(t);
    if (it !== undefined) return { mgmtNo: t, itemName: it };
    if (/^\d+$/.test(t)) return assetBySerial.get(t) ?? null;
    return null;
  }
  function onMgmt(key: string, v: string) {
    // 타이핑 중엔 관리번호는 그대로 두고 품명만 미리보기(연번이 접두어로 겹칠 때 입력 꼬임 방지)
    const a = resolveAsset(v.trim());
    patch(key, { mgmtNo: v, itemName: a ? shortenItemName(a.itemName) : "" });
  }
  function onMgmtBlur(key: string, v: string) {
    const a = resolveAsset(v.trim());
    if (a && a.mgmtNo !== v) patch(key, { mgmtNo: a.mgmtNo, itemName: shortenItemName(a.itemName) });
  }
  function onBName(key: string, v: string) {
    const b = borrowerByName.get(v.trim());
    patch(key, b ? { bName: v, bIdNo: b.idNo || "", bPhone: b.phone || "" } : { bName: v });
  }
  function onRName(key: string, v: string) {
    const b = borrowerByName.get(v.trim());
    patch(key, b ? { rName: v, rIdNo: b.idNo || "", rPhone: b.phone || "" } : { rName: v });
  }
  const addRow = () => setRows((rs) => [...rs, emptyRow()]);
  const removeRow = (key: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : rs));

  const filled = rows.filter((r) => r.mgmtNo.trim() && r.bName.trim());
  const dateOk = !loanedAt || !!parseFlexibleDate(loanedAt);
  const retOk = !returnedAt || !!parseFlexibleDate(returnedAt);

  async function submit() {
    setErr(""); setMsg("");
    if (!filled.length) { setErr("관리번호와 대여자가 모두 입력된 행이 없습니다."); return; }
    if (!loanedAt.trim()) { setErr("공통 대여일자를 입력하세요."); return; }
    if (!dateOk) { setErr("대여일자 형식을 확인하세요(예: 251119 또는 25.11.19)."); return; }
    if (!retOk) { setErr("반납일자 형식을 확인하세요."); return; }

    const payload: ArchiveRow[] = filled.map((r) => {
      const a = resolveAsset(r.mgmtNo.trim());
      return {
      mgmtNo: a ? a.mgmtNo : r.mgmtNo.trim(),
      itemName: (r.itemName.trim() || (a ? shortenItemName(a.itemName) : "")),
      loanedAt, reason, manager, returnedAt,
      borrower: { name: r.bName.trim(), idNo: r.bIdNo.trim(), phone: r.bPhone.trim() },
      returner: r.rDiff
        ? { name: r.rName.trim(), idNo: r.rIdNo.trim(), phone: r.rPhone.trim() }
        : { name: r.bName.trim(), idNo: r.bIdNo.trim(), phone: r.bPhone.trim() },
      };
    });

    setBusy(true);
    const res = await createArchiveLoansAction(payload);
    setBusy(false);
    if (res.fail > 0 && res.ok === 0) { setErr(res.error || "입력에 실패했습니다."); return; }
    setMsg(`저장 완료 — ${res.ok}건${res.fail ? ` · 실패 ${res.fail}건(${res.error ?? ""})` : ""}`);
    setRows([emptyRow(), emptyRow(), emptyRow()]);
    router.refresh();
  }

  return (
    <>
      <datalist id="arch-borrowers">
        {borrowers.map((b) => (
          <option key={(b.id || b.name) + (b.idNo || "")} value={b.name}>{b.idNo ? `${b.idNo}${b.phone ? " · " + b.phone : ""}` : b.phone || ""}</option>
        ))}
      </datalist>
      <datalist id="arch-managers">{managers.map((m) => <option key={m} value={m} />)}</datalist>

      <PageHeader
        title="과거 대여내역 입력"
        description="이전 대여 기록을 디지털화 — 자산관리자 전용"
        icon={<History className="h-6 w-6" />}
        actions={<Button variant="outline" size="sm" onClick={() => router.push("/loans")}><ArrowLeft className="h-4 w-4" /> 대여·반납</Button>}
      />

      {/* 공통값 */}
      <SoftCard className="mb-4">
        <div className="mb-2 text-[13px] font-bold text-foreground">공통값 <span className="font-normal text-muted-foreground">— 아래 모든 행에 동일하게 적용</span></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="대여일자" required hint="251119 · 25.11.19 모두 가능">
            <Input value={loanedAt} onChange={(e) => setLoanedAt(e.target.value)} placeholder="251119" inputMode="numeric" />
          </Field>
          <Field label="사유"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="사업운영 관련" /></Field>
          <Field label="관리자"><Input list="arch-managers" value={manager} onChange={(e) => setManager(e.target.value)} placeholder="처리 담당자" /></Field>
          <Field label="반납일자" hint="미반납이면 비움">
            <Input value={returnedAt} onChange={(e) => setReturnedAt(e.target.value)} placeholder="260205" inputMode="numeric" />
          </Field>
        </div>
        {loanedAt && !dateOk && <p className="mt-1 text-xs text-pastel-coralInk">대여일자 형식을 확인하세요.</p>}
        {loanedAt && dateOk && <p className="mt-1 text-xs text-muted-foreground">→ 저장: {parseFlexibleDate(loanedAt)}{returnedAt && retOk ? ` · 반납 ${parseFlexibleDate(returnedAt)}` : ""}</p>}
      </SoftCard>

      {/* 행들 */}
      <SoftCard padded={false} className="mb-4">
        <div className="flex items-center justify-between px-5 py-3">
          <span className="text-[13px] font-bold text-foreground">대여 물품·대여자 <span className="font-normal text-primary">{filled.length}</span>건</span>
          <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-4 w-4" /> 행 추가</Button>
        </div>
        <ul className="divide-y divide-black/[0.05]">
          {rows.map((r, i) => {
            const found = !!resolveAsset(r.mgmtNo.trim());
            return (
              <li key={r.key} className="px-5 py-3">
                <div className="flex items-start gap-3">
                  <span className="mt-2 w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1 space-y-2">
                    {/* 관리번호 → 품명 */}
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
                      <Input value={r.mgmtNo} onChange={(e) => onMgmt(r.key, e.target.value)} onBlur={(e) => onMgmtBlur(r.key, e.target.value)} placeholder="관리번호 또는 대괄호 숫자(예: 515)" className="font-mono text-[13px]" />
                      <Input value={r.itemName} onChange={(e) => patch(r.key, { itemName: e.target.value })}
                        placeholder={r.mgmtNo.trim() && !found ? "자산 없음 — 품명 직접 입력" : "품명(자동)"} />
                    </div>
                    {/* 대여자 */}
                    <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr]">
                      <Input list="arch-borrowers" value={r.bName} onChange={(e) => onBName(r.key, e.target.value)} placeholder="대여자 이름" />
                      <Input value={r.bIdNo} onChange={(e) => patch(r.key, { bIdNo: e.target.value })} placeholder="사번/학번" />
                      <Input value={r.bPhone} onChange={(e) => patch(r.key, { bPhone: e.target.value })} placeholder="전화번호" inputMode="tel" />
                    </div>
                    {/* 반납자 */}
                    {!r.rDiff ? (
                      <button type="button" onClick={() => patch(r.key, { rDiff: true, rName: r.bName, rIdNo: r.bIdNo, rPhone: r.bPhone })}
                        className="text-xs text-muted-foreground hover:text-foreground">
                        반납자: <b className="text-foreground">대여자와 동일</b> · 다르면 클릭
                      </button>
                    ) : (
                      <div className="rounded-xl bg-accent/50 p-2">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-xs font-medium text-foreground">반납자(대여자와 다름)</span>
                          <button type="button" onClick={() => patch(r.key, { rDiff: false })} className="text-xs text-muted-foreground hover:text-foreground">동일로 되돌리기</button>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr]">
                          <Input list="arch-borrowers" value={r.rName} onChange={(e) => onRName(r.key, e.target.value)} placeholder="반납자 이름" />
                          <Input value={r.rIdNo} onChange={(e) => patch(r.key, { rIdNo: e.target.value })} placeholder="사번/학번" />
                          <Input value={r.rPhone} onChange={(e) => patch(r.key, { rPhone: e.target.value })} placeholder="전화번호" inputMode="tel" />
                        </div>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => removeRow(r.key)} aria-label="행 삭제"
                    className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-pastel-coralInk hover:bg-pastel-coral/40"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            );
          })}
        </ul>
      </SoftCard>

      {err && <p className="mb-2 text-sm text-pastel-coralInk">{err}</p>}
      {msg && <p className="mb-2 text-sm text-pastel-mintInk">{msg}</p>}
      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={busy || !filled.length}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {filled.length}건 저장
        </Button>
        <span className="text-xs text-muted-foreground">대여자·반납자는 입력 시 <b className="text-foreground">대여자 목록</b>에 자동 저장되어 다음부터 자동완성됩니다.</span>
      </div>
    </>
  );
}
