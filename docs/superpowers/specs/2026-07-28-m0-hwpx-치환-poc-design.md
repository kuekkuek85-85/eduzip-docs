# M0 설계 — HWPX 템플릿 치환 PoC

> 프로젝트: 에듀집 등록 문서 자동화 (PRD_에듀집-등록문서-자동화.md 기반)
> 범위: M0 (전체 필드 템플릿화). UI·분석기·LLM 없음.
> 작성일: 2026-07-28 / 승인: 사용자 동의 완료

## 목표
예시 HWPX 2종(개인정보처리방침·체크리스트)의 고유값을 `{{PLACEHOLDER}}`로 치환한
**재사용 가능한 템플릿 파일**을 만들고, 임의의 테스트값(JSON)으로 채운 완성본이
**한글에서 서식 깨짐 없이 열림**을 검증한다.

검증 기준(PRD M0): 성명·서비스명 등 고유값을 테스트값으로 치환 후 한글에서 정상 개봉.

## 파일 레이아웃
```
templates/
  privacy-policy.template.hwpx   원본 개인정보처리방침 → 플레이스홀더 치환본
  checklist.template.hwpx        원본 체크리스트 → 플레이스홀더 치환본
scripts/
  build-templates.mjs   원본 예시 hwpx → 템플릿 hwpx 생성 (치환 규칙 = 진실의 원천)
  fill.mjs              템플릿 + 값(JSON) → 완성 hwpx (런타임 치환 검증)
lib/
  hwpx.mjs              hwpx unzip/rezip 유틸 (mimetype 무압축·최상단 보장)
fixtures/
  sample-values.json    테스트값 (홍길동/테스트앱 등)
out/                    생성 결과물
```

## HWPX 조작 원칙
- `fflate`로 unzip → `Contents/section0.xml` **문자열 치환** → rezip.
- **mimetype은 무압축(STORE)·아카이브 최상단** — 한글 파일 손상 방지.
- **`<hp:linesegarray>`는 전부 제거한다** (한글이 열 때 재계산). ⚠️ PRD 부록 A의 "그대로
  두면 재계산" 가정은 **틀림** — 텍스트 길이가 바뀌면 stale `textpos`가 실제 길이와 어긋나
  한글이 "손상/변조"로 개봉 거부. 실험으로 확정. 제거 시 개행 품질도 더 좋음.
- **XML 이스케이프는 `&`,`<`,`>` 만.** `'`→`&apos;`, `"`→`&quot;` 는 금지 —
  한글 HWPX 파서가 이 엔티티를 거부해 "손상/변조" 처리. 원본도 raw 따옴표 사용.
- 셀 값은 대부분 단일 `<hp:t>` 노드 → 전체 XML 문자열 대상 단순 치환으로 안전.

## 치환 순서 (긴/구체 문자열 먼저 — 부분일치 오염 방지)
성명과 공급자명(`{성명}(개인)`)이 다른 필드이고 성명이 공급자명의 부분 문자열이므로 순서가 중요.
구체 규칙은 개인정보를 포함하므로 git 제외 파일 `templates/_source-map.json` 에 둔다.
치환 우선순위(긴/구체 → 짧은 순):

1. 이메일 → `{{OFFICER_EMAIL}}`
2. 접속 URL → `{{SERVICE_URL}}`
3. `{공급자}(개인)` → `{{SUPPLIER}}`  (체크리스트 공급자)
4. 소속(학교) → `{{OFFICER_ORG}}`
5. 업무시간 → `{{OFFICE_HOURS}}`
6. `N년 (YYYY. M. D.까지)` → `{{RETENTION}}`  (날짜 치환보다 먼저)
7. 보유 종료일 `YYYY. M. D.` → `{{RETENTION_END_DOT}}`  (4조 파기시점 등 잔여)
8. 시행일(긴 서식) → `{{EFFECTIVE_DATE_LONG}}`
9. 최종수정일(긴 서식) → `{{REVISED_DATE_LONG}}`
10. 작성일 `YYYY. M. D.(요일)` → `{{WRITTEN_DATE_DOT}}`
11. 처리 목적 → `{{PURPOSE}}`
12. 수집 항목 → `{{ITEMS}}`
13. 파기 비고 → `{{RETENTION_NOTE}}`
14. 특장점 3줄 → `{{FEATURE_1}} {{FEATURE_2}} {{FEATURE_3}}`
15. 문의 전화 → `{{OFFICER_PHONE}}`
16. 성명(잔여) → `{{OFFICER_NAME}}`
17. 서비스명 → `{{SERVICE_NAME}}`  (가장 마지막, 최다 등장)

> build-templates.mjs가 `_source-map.json` 규칙을 순서대로 적용하고, 각 규칙의 **적용 횟수를
> 출력**해 예상 횟수와 다르면 즉시 드러나게 한다(치환 오염 조기 감지).

## M0 결정사항 (승인됨)
- **A. 제9조 위탁 표**: 예시 6행 그대로 정적 유지. 행 동적화는 M1.
- **B. 본문 산문 속 "Supabase"**(4조·5조): 정적(유형 B 기본값). 실제 DB 반영은 M3.
- **C. 날짜 3서식**: 서식별 별도 플레이스홀더. fill.mjs가 입력 날짜로 각 서식 생성.

## fill.mjs 날짜 처리
입력 JSON은 ISO 날짜(`effectiveDate`, `revisedDate`, `writtenDate`, `retentionEndDate`)를 받고
fill.mjs가 각 플레이스홀더 서식으로 변환:
- `_LONG`  → `YYYY년 M월 D일`
- `_DOT`   → `YYYY. M. D.` (작성일은 `(요일)` 부가)
- `RETENTION` → `N년 (YYYY. M. D.까지)`

## 체크리스트 마킹
M0(유형 B 기준)에서는 9개 항목 모두 충족. ■/□는 예시 그대로 정적 유지하되,
검증을 위해 fill.mjs가 문자 치환 동작 자체는 확인(예: 특정 셀 ■↔□ 토글 테스트).
※ 결과 기반 동적 마킹 로직은 M4.

## 검증 방법
`node scripts/fill.mjs fixtures/sample-values.json` → `out/`에 완성본 2개 생성.
**사용자가 한글에서 개봉**하여 서식 깨짐 여부 확인(수동 체크리스트). 미개봉 시 M0 미완료.

## 비목표(M0)
UI, 사이트/GitHub 분석기, LLM, 위탁표 행 동적화, 유형 A/C 분기, PDF, 배포.

---

## M1 추가 — 위탁 표 행 동적화 (구현·검증 완료)
- 범용 엔진 `setTableRows(xml, tableId, rows)`(lib/hwpx.mjs) + 제9조 위탁 표(2057200004)에만 적용.
- 첫 데이터 행 프로토타입 복제 → 셀 값 교체 → `cellAddr rowAddr` 순번화 → `hp:p id` 전역
  최대+1부터 유일 재발급 → `rowCnt`·`hp:sz height`(rowCnt×1500) 갱신.
- 입력: `values.processors: [{name, task, retention}]`. fill.mjs가 매핑.
- 검증: 6행→2행/9행 모두 rowCnt·rowAddr(0..N)·새 id 유일·zip 무결성 통과 + 한글 개봉 정상.
- 위탁사 0개(제9조 생략) 분기는 M4(유형 A 조문 재번호)로 연기.
- 참고: 예시 원본에 이미 중복 hp:p id가 있으나 한글이 허용함(전역 유일 강제 불필요).
```
