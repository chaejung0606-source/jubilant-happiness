// 배포(마스터 푸시)마다 package.json version 의 patch 를 +1 한다.
// 버전 기준은 오직 package.json (git 커밋 수·빌드 번호에 의존하지 않음 — 얕은 복제/squash 대비).
// 사용: 코드 수정 → npm run sync-version → 커밋(끝에 "— v1.1.NNN") → 푸시
import { readFileSync, writeFileSync } from "node:fs";

const pkgPath = new URL("../package.json", import.meta.url);
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const [a, b, c] = String(pkg.version || "1.0.0").split(".").map((n) => parseInt(n, 10) || 0);
pkg.version = `${a}.${b}.${c + 1}`;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
console.log(`version: ${a}.${b}.${c} → ${pkg.version}`);
