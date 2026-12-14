import { readFileSync } from "node:fs";

// 버전 기준 = package.json version. 빌드 시각 = prebuild 가 기록한 build-info.json(KST).
let version = "1.0.0";
let buildDate = "";
try {
  version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version || version;
} catch { /* noop */ }
try {
  buildDate = JSON.parse(readFileSync(new URL("./build-info.json", import.meta.url), "utf8")).buildDate || "";
} catch { /* noop */ }
// 파일이 없거나(개발 서버) 형식이 어긋나면 그때 KST 로 계산
if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(buildDate)) {
  const p = (n) => String(n).padStart(2, "0");
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  buildDate = `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_VERSION: `v${version}`,
    NEXT_PUBLIC_BUILD_DATE: buildDate,
  },
};

export default nextConfig;
