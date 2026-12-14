// 플랫폼 버전·업데이트 일시 — 기준은 package.json version(빌드 시 next.config 가 환경변수로 주입).
// 값이 없으면(환경변수 미주입) 기본값 사용.
export const APP_VERSION = process.env.NEXT_PUBLIC_BUILD_VERSION || "v1.0.0";
export const APP_BUILD = process.env.NEXT_PUBLIC_BUILD_DATE || "";
