"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogIn, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/form-controls";
import { loginAction } from "@/app/login/actions";

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setBusy(true);
    const r = await loginAction(username, password);
    if (!r.ok) { setBusy(false); setError(r.error || "로그인 실패"); return; }
    router.replace(r.role === "open" ? "/loans" : "/");
    router.refresh();
  }

  return (
    <div className="ceramic-page flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app-icon-192.png" alt="" className="mb-3 h-16 w-16 rounded-2xl shadow-soft" />
          <h1 className="text-xl font-bold tracking-tight text-foreground">COSS자산관리</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">SDU COSS 사업단 · 로그인</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-card bg-card p-6 shadow-soft ring-1 ring-black/[0.04]">
          <Field label="아이디" required>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="아이디" autoComplete="username" autoFocus />
          </Field>
          <Field label="비밀번호" required>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="비밀번호" autoComplete="current-password" />
          </Field>
          {error && <p className="text-sm text-pastel-coralInk">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} 로그인
          </Button>
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            계정은 <b className="text-foreground">자산관리자</b>(전체) / <b className="text-foreground">열린계정</b>(대여·반납)으로 나뉩니다.
            계정 발급은 관리자에게 문의하세요.
          </p>
        </form>
      </div>
    </div>
  );
}
