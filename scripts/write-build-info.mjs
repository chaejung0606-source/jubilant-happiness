// prebuild 단계에서 1회만 실행 — 빌드 시각(KST)을 build-info.json 에 기록한다.
// next.config 가 여러 번 평가되며 분이 바뀌면 서버 HTML과 브라우저 값이 달라 hydration 오류가 나므로
// 빌드당 한 번만 고정해 둔다. (dev 서버에는 파일이 없어 next.config 가 그때 계산)
import { writeFileSync } from "node:fs";

const p = (n) => String(n).padStart(2, "0");
const k = new Date(Date.now() + 9 * 60 * 60 * 1000); // UTC+9 (KST)
const buildDate = `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
writeFileSync(new URL("../build-info.json", import.meta.url), JSON.stringify({ buildDate }) + "\n");
console.log(`build-info: ${buildDate} (KST)`);
