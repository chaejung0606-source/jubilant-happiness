"use server";

import { cookies } from "next/headers";
import { verifyLogin } from "@/lib/auth";
import { signSession, SESSION_COOKIE } from "@/lib/session";

export async function loginAction(username: string, password: string): Promise<{ ok: boolean; role?: "admin" | "open"; error?: string }> {
  try {
    const u = (username || "").trim();
    if (!u || !password) return { ok: false, error: "아이디와 비밀번호를 입력하세요." };
    const res = await verifyLogin(u, password);
    if (!res) return { ok: false, error: "아이디 또는 비밀번호가 올바르지 않습니다." };
    const token = await signSession({ username: res.username, role: res.role });
    const jar = await cookies();
    jar.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 86400,
    });
    return { ok: true, role: res.role };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "로그인에 실패했습니다." };
  }
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}
