"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, LogOut } from "lucide-react";
import { NAV_ITEMS, navForRole, isActive } from "@/lib/nav";
import { APP_VERSION, APP_BUILD } from "@/lib/version";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { logoutAction } from "@/app/login/actions";
import { cn } from "@/lib/utils";

export interface ShellUser { username: string; role: Role }

/** 사이드바 + 모바일 드로어를 갖춘 앱 셸. 데스크톱·태블릿 공용 반응형. */
export function AppShell({ children, connected = false, user }: { children: React.ReactNode; connected?: boolean; user?: ShellUser | null }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);

  // 경로가 바뀌면 모바일 드로어를 닫는다.
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // 로그인 화면은 셸 없이
  if (pathname === "/login") return <>{children}</>;

  const items = navForRole(user?.role);

  return (
    <div className="lg:grid lg:grid-cols-[264px_1fr]">
      {/* ── 데스크톱 고정 사이드바 ── */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-black/[0.06] bg-card/70 px-4 py-5 lg:flex">
        <Brand />
        <Nav pathname={pathname} items={items} />
        <UserBox user={user} />
        <FooterNote connected={connected} />
      </aside>

      {/* ── 모바일/태블릿 상단바 ── */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-black/[0.06] bg-card/85 px-4 py-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="메뉴 열기"
          className="grid h-10 w-10 place-items-center rounded-2xl bg-card shadow-soft ring-1 ring-black/[0.06] active:scale-95"
        >
          <Menu className="h-5 w-5" />
        </button>
        <BrandCompact />
      </header>

      {/* ── 모바일 드로어 ── */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="메뉴 닫기"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          />
          <aside className="absolute left-0 top-0 flex h-full w-[82%] max-w-[300px] flex-col bg-card px-4 py-5 shadow-soft-lg animate-fade-in-up">
            <div className="mb-2 flex items-center justify-between">
              <Brand />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="닫기"
                className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <Nav pathname={pathname} items={items} />
            <UserBox user={user} />
            <FooterNote connected={connected} />
          </aside>
        </div>
      )}

      {/* ── 본문 ── */}
      <main className="ceramic-page min-h-screen">
        <div className="mx-auto w-full max-w-[1440px] animate-fade-in-up px-4 py-6 md:px-8 md:py-9">
          {children}
        </div>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/" className="mb-6 flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/app-icon-192.png" alt="" className="h-11 w-11 rounded-2xl shadow-soft" />
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight text-foreground">COSS자산관리</div>
        <div className="text-[11px] text-muted-foreground">SDU COSS 사업단</div>
      </div>
    </Link>
  );
}

function BrandCompact() {
  return (
    <div className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/app-icon-192.png" alt="" className="h-8 w-8 rounded-xl shadow-soft" />
      <span className="text-sm font-bold tracking-tight text-foreground">COSS자산관리</span>
    </div>
  );
}

function Nav({ pathname, items }: { pathname: string; items: typeof NAV_ITEMS }) {
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-all",
              active
                ? "bg-primary text-primary-foreground shadow-pill"
                : "text-foreground/75 hover:bg-accent hover:text-foreground"
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={2.1} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function UserBox({ user }: { user?: ShellUser | null }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  if (!user) return null;
  const role = ROLE_LABELS[user.role] ?? ROLE_LABELS.open;
  async function logout() {
    setBusy(true);
    await logoutAction();
    router.replace("/login");
    router.refresh();
  }
  return (
    <div className="mt-3 flex items-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-soft ring-1 ring-black/[0.04]">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-foreground">{user.username}</div>
        <div className="truncate text-[11px] text-muted-foreground">{role.label} · {role.desc}</div>
      </div>
      <button onClick={logout} disabled={busy} className="grid h-8 w-8 place-items-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground" title="로그아웃">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

function FooterNote({ connected }: { connected: boolean }) {
  return (
    <div className="mt-4 space-y-2">
      <div className="rounded-2xl bg-card px-3 py-2.5 ring-1 ring-black/[0.04]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sdu-logo-stacked.png" alt="SDU 데이터보안활용 혁신융합대학 사업단" className="h-9 w-auto" />
      </div>
      <div className="rounded-2xl bg-pastel-mint/60 px-3 py-2.5 text-[11px] leading-relaxed text-pastel-mintInk">
        {connected ? "Google Sheets 연동됨 · 실데이터" : "더미 데이터로 동작 중 · 연동 전 미리보기"}
      </div>
      <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
        <span className="font-medium">COSS자산관리</span>
        <span className="tabular-nums">v{APP_VERSION} · {APP_BUILD}</span>
      </div>
    </div>
  );
}
