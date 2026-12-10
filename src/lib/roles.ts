// 권한(2종). 가벼운 모듈 — Edge 미들웨어·서버·클라이언트 공용.
export type Role = "admin" | "open";

export const ROLE_LABELS: Record<Role, { label: string; desc: string }> = {
  admin: { label: "자산관리자", desc: "전체 권한" },
  open: { label: "열린계정", desc: "대여·반납만" },
};

/** 과거 manager/viewer 등은 모두 open(열린계정)으로 수렴. admin 만 관리자. */
export const normRole = (r: string): Role => (String(r ?? "").trim() === "admin" ? "admin" : "open");
