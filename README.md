# 에듀집 등록 문서 자동화

링크만 넣으면 「개인정보 처리방침」과 「학습지원 소프트웨어 필수기준 체크리스트」 HWPX가
완성되는 웹 서비스. (PRD: `PRD_에듀집-등록문서-자동화.md` 참고)

## 진행 상황
- **M0 — HWPX 템플릿 치환 PoC** ✅ (한글 개봉 검증 완료)
- **M1 — 위탁 표 행 동적 추가/삭제** ✅ (6행→2행/9행, 한글 개봉 검증 완료)

예시 HWPX 2종의 고유값을 `{{PLACEHOLDER}}`로 치환한 재사용 템플릿을 만들고,
값(JSON)으로 채운 완성본을 생성한다. 제9조 위탁 표는 `processors` 배열 개수만큼
행을 동적 생성한다. UI·분석기·LLM 없음.

### 구조
```
templates/
  _source-privacy.hwpx / _source-checklist.hwpx   원본 예시(개인정보 포함 → git 제외)
  privacy-policy.template.hwpx / checklist.template.hwpx   생성된 플레이스홀더 템플릿(커밋됨)
scripts/
  build-templates.mjs   원본 → 템플릿 (치환 규칙 + 적용 횟수 검증)
  fill.mjs              템플릿 + 값 → 완성본
lib/hwpx.mjs            hwpx unzip/rezip (mimetype 무압축·최상단 보장)
fixtures/sample-values.json   테스트값
out/                   완성본 출력
docs/superpowers/specs/   설계 문서
```

### 사용법
```bash
npm install
npm run fill                     # 템플릿 + fixtures/sample-values.json → out/
# 또는: node scripts/fill.mjs <values.json> [outDir]
```
> `npm run build:templates`(원본→템플릿 재생성)는 개인정보가 포함된
> `templates/_source-*.hwpx`가 필요하며, 이 파일들은 git에서 제외되어 있다.
> 저장소에는 이미 생성된 `*.template.hwpx`가 포함되므로 `fill`은 바로 동작한다.

### 플레이스홀더
`SERVICE_NAME, SERVICE_URL, SUPPLIER, OFFICER_NAME, OFFICER_ORG, OFFICER_EMAIL,`
`OFFICER_PHONE, OFFICE_HOURS, PURPOSE, ITEMS, RETENTION, RETENTION_NOTE,`
`RETENTION_END_DOT, EFFECTIVE_DATE_LONG, REVISED_DATE_LONG, WRITTEN_DATE_DOT,`
`FEATURE_1~3`

날짜는 ISO(`YYYY-MM-DD`) 입력 → 서식별 자동 변환(`YYYY년 M월 D일` / `YYYY. M. D.(요일)` 등).

### 동적 표 (M1)
`processors: [{ name, task, retention }, …]` 배열을 넣으면 제9조 위탁 표(id `2057200004`)가
그 개수만큼 행을 생성한다. 범용 엔진 `setTableRows(xml, tableId, rows)`(lib/hwpx.mjs):
첫 데이터 행을 프로토타입으로 복제 → 셀 값 교체 → `cellAddr rowAddr` 순번화 →
`hp:p id` 전역 유일 재발급 → `rowCnt`·표 높이 갱신. (0개 처리는 M4)

### HWPX 생성 주의 (실측 확정)
- `linesegarray`(줄바꿈 캐시)는 **제거**해야 함. 글자 수가 바뀌면 stale `textpos`가
  어긋나 한글이 "손상/변조"로 개봉 거부. → `stripLinesegarray()`.
- XML 이스케이프는 `& < >`만. `&apos;`/`&quot;`는 한글 파서가 거부.

### 인수 기준
`out/`의 완성본을 **한글(2020 이상)에서 열어 서식 깨짐이 없어야** 완료. (M0·M1 검증 완료)

### 남은 마일스톤
수동입력 UI + 문서생성(M2), 사이트/GitHub 분석기(M3),
LLM 문구·체크리스트 자동판정·유형 A/B/C 분기(M4), PDF·프로젝트 저장·배포(M5).
