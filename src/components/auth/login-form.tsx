"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogIn, Loader2, ShieldCheck, ArrowLeftRight, ArrowLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/form-controls";
import { loginAction, openEntryAction } from "@/app/login/actions";
import { APP_VERSION, APP_BUILD } from "@/lib/version";

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = React.useState<"choose" | "admin">("choose");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState<"" | "admin" | "open">("");
  const [error, setError] = React.useState("");

  // QR 딥링크(?code=관리번호)로 들어온 경우 — 로그인 후 대여·반납으로 바로 연결.
  function scannedCode(): string {
    try { const p = new URLSearchParams(window.location.search); return p.get("code") || p.get("c") || ""; } catch { return ""; }
  }
  function loansTarget(): string {
    const code = scannedCode();
    return code ? `/loans?code=${encodeURIComponent(code)}` : "/loans";
  }

  async function submitAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setBusy("admin");
    const r = await loginAction(username, password);
    if (!r.ok) { setBusy(""); setError(r.error || "로그인 실패"); return; }
    // 열린계정이거나 QR 스캔으로 들어온 경우 대여·반납으로, 그 외 관리자는 홈으로.
    router.replace(r.role === "open" || scannedCode() ? loansTarget() : "/");
    router.refresh();
  }

  async function enterOpen() {
    setError(""); setBusy("open");
    const r = await openEntryAction();
    if (!r.ok) { setBusy(""); setError(r.error || "진입 실패"); return; }
    router.replace(loansTarget());
    router.refresh();
  }

  return (
    <div className="ceramic-page flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-2xl">
        <div className="mb-8 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app-icon-192.png" alt="" className="mb-3 h-16 w-16 rounded-2xl shadow-soft" />
          <h1 className="text-2xl font-bold tracking-tight text-foreground">COSS자산관리</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">SDU COSS 사업단</p>
        </div>

        {mode === "choose" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {/* 자산관리자 */}
            <button
              onClick={() => { setError(""); setMode("admin"); }}
              className="group flex flex-col items-start gap-3 rounded-card bg-card p-6 text-left shadow-soft ring-1 ring-black/[0.04] transition-all hover:-translate-y-0.5 hover:shadow-soft-lg"
            >
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-pastel-mint text-pastel-mintInk"><ShieldCheck className="h-6 w-6" /></span>
              <div>
                <div className="flex items-center gap-1 text-lg font-bold text-foreground">자산관리자 <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" /></div>
                <p className="mt-1 text-sm text-muted-foreground">전체 메뉴 관리. <b className="text-foreground">아이디·비밀번호</b> 로그인</p>
              </div>
            </button>

            {/* 대여반납하기 */}
            <button
              onClick={enterOpen}
              disabled={busy === "open"}
              className="group flex flex-col items-start gap-3 rounded-card bg-primary p-6 text-left text-primary-foreground shadow-pill transition-all hover:-translate-y-0.5 hover:bg-brand-500 disabled:opacity-70"
            >
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/20">
                {busy === "open" ? <Loader2 className="h-6 w-6 animate-spin" /> : <ArrowLeftRight className="h-6 w-6" />}
              </span>
              <div>
                <div className="flex items-center gap-1 text-lg font-bold">대여반납하기 <ChevronRight className="h-4 w-4 opacity-80 transition-transform group-hover:translate-x-0.5" /></div>
                <p className="mt-1 text-sm text-primary-foreground/90">로그인 없이 바로 <b>대여·반납</b>만</p>
              </div>
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-sm">
            <form onSubmit={submitAdmin} className="space-y-4 rounded-card bg-card p-6 shadow-soft ring-1 ring-black/[0.04]">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setMode("choose"); setError(""); }} className="grid h-8 w-8 place-items-center rounded-xl text-muted-foreground hover:bg-accent" title="뒤로">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span className="flex items-center gap-1.5 text-sm font-bold text-foreground"><ShieldCheck className="h-4 w-4 text-pastel-mintInk" /> 자산관리자 로그인</span>
              </div>
              <Field label="아이디" required>
                <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="아이디" autoComplete="username" autoFocus />
              </Field>
              <Field label="비밀번호" required>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="비밀번호" autoComplete="current-password" />
              </Field>
              {error && <p className="text-sm text-pastel-coralInk">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy === "admin"}>
                {busy === "admin" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} 로그인
              </Button>
            </form>
          </div>
        )}

        {mode === "choose" && error && <p className="mt-3 text-center text-sm text-pastel-coralInk">{error}</p>}

        <p className="mt-8 text-center text-xs text-muted-foreground">
          플랫폼 {APP_VERSION}{APP_BUILD ? ` · 업데이트 ${APP_BUILD} 기준` : ""}
        </p>
      </div>
    </div>
  );
}
