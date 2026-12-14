# COSS자산관리 — 변경 이력 (HANDOFF)

플랫폼 버전은 `package.json`의 `version`(형식 `1.1.NNN`)이 기준입니다.
배포 절차: **코드 수정 → `npm run sync-version` → 커밋(끝에 `— v1.1.NNN`) → 푸시**.
배포 후 화면 푸터의 버전 번호로 새 빌드 반영 여부를 확인합니다(번호가 안 올라갔으면 미배포).

최신 순으로 버전별 한 줄씩 기록합니다.

## 변경 이력

> 패치번호는 **브랜치 커밋 수 기준**으로 시작합니다(이전 커밋들 반영). 커밋 N번째 ≈ `v1.1.N`.

- **v1.1.29** (2026-12-14, 과거 대여내역 입력 — 자산관리자 전용) · QA 9/9 통과
  - `/loans/archive` 신설(열린계정 차단): 공통값(대여일자·사유·관리자·반납일자) + 행별 관리번호·대여자 일괄 입력
  - 날짜 유연 파싱(251119·25.11.19·2025-11-19 → YYYY-MM-DD), 관리번호→품명 자동(길면 대표문구)
  - **대여자 목록(borrowers) 탭 신설** + 자동완성/자동저장, 대여자 선택 시 반납자 자동 동일
  - 스키마 증설(비파괴): loans 에 `returnerName/returnerIdNo/returnerPhone`, `borrowers` 탭 → **Code.gs 재배포 필요**

- **v1.1.28** (2026-12-14, 플랫폼 버전 표시 체계 적용 + 이전 커밋 반영 카운트) · QA 9/9 통과
  - `package.json` version 기준 버전 + prebuild에서 기록한 KST 빌드시각을 `next.config` env로 주입
  - 홈 푸터·로그인(공개) 화면·사이드바에 `v1.1.NNN · 업데이트 yyyy-mm-dd HH:MM` 표시
  - `scripts/sync-version.mjs`(patch +1), `scripts/write-build-info.mjs`(build-info.json 1회 기록) 추가
  - 이전 커밋 27건을 반영해 패치번호를 커밋 수에 맞춤(이번 커밋이 28번째 → v1.1.28)
