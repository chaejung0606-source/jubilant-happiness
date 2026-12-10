import {
  LayoutDashboard,
  Boxes,
  Scale,
  ArrowLeftRight,
  FlaskConical,
  Gift,
  Settings,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "@/lib/roles";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  open?: boolean; // 열린계정도 볼 수 있는 메뉴
}

/** 좌측 메뉴 — 실제 앱 메뉴 구조. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "대시보드", icon: LayoutDashboard },
  { href: "/assets", label: "자산", icon: Boxes },
  { href: "/reconcile", label: "자산 대사", icon: Scale },
  { href: "/loans", label: "대여 및 반납", icon: ArrowLeftRight, open: true },
  { href: "/consumables", label: "소모품", icon: FlaskConical },
  { href: "/promo", label: "홍보물품", icon: Gift },
  { href: "/settings", label: "설정", icon: Settings },
];

/** 권한별 메뉴. 열린계정은 대여·반납만. */
export function navForRole(role: Role | undefined): NavItem[] {
  return role === "open" ? NAV_ITEMS.filter((i) => i.open) : NAV_ITEMS;
}

/** 현재 경로가 메뉴 항목에 해당하는지 (루트는 정확 일치). */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}
