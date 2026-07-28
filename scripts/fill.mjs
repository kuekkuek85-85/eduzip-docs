// 템플릿 hwpx + 값(JSON) → 완성 hwpx.
// 날짜는 ISO 입력을 받아 서식별 플레이스홀더로 변환한다.
// 사용법: node scripts/fill.mjs <values.json> [outDir]

import { readHwpx, writeHwpx, getSectionXml, setSectionXml, setTableRows } from '../lib/hwpx.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
function parseISO(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return { y, m, d, wd: WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
}
const longDate = (s) => { const { y, m, d } = parseISO(s); return `${y}년 ${m}월 ${d}일`; };
const dotDate = (s) => { const { y, m, d } = parseISO(s); return `${y}. ${m}. ${d}.`; };
const dotDateWd = (s) => { const { wd } = parseISO(s); return `${dotDate(s)}(${wd})`; };

// XML 텍스트 노드 이스케이프.
// 주의: 한글 HWPX 파서는 &apos;/&quot; 엔티티를 거부해 "문서 손상"으로 처리한다.
// XML 텍스트 내용에서 ' 와 " 는 raw 로 두어도 합법이므로 & < > 만 이스케이프한다.
// (원본 예시 파일도 엔티티 없이 raw 따옴표를 사용함.)
function xmlEscape(v) {
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
const feat = (s) => (String(s).startsWith('◦') ? String(s) : '◦' + s);

function buildMap(v) {
  const m = {
    SERVICE_NAME: v.serviceName,
    SERVICE_URL: v.serviceUrl,
    SUPPLIER: v.supplier,
    OFFICER_NAME: v.officerName,
    OFFICER_ORG: v.officerOrg,
    OFFICER_EMAIL: v.officerEmail,
    OFFICER_PHONE: v.officerPhone,
    OFFICE_HOURS: v.officeHours,
    PURPOSE: v.purpose,
    ITEMS: Array.isArray(v.items) ? v.items.join(', ') : v.items,
    RETENTION_NOTE: v.retentionNote,
    RETENTION: `${v.retentionYears}년 (${dotDate(v.retentionEndDate)}까지)`,
    RETENTION_END_DOT: dotDate(v.retentionEndDate),
    EFFECTIVE_DATE_LONG: longDate(v.effectiveDate),
    REVISED_DATE_LONG: longDate(v.revisedDate),
    WRITTEN_DATE_DOT: dotDateWd(v.writtenDate),
    FEATURE_1: feat(v.features?.[0] ?? ''),
    FEATURE_2: feat(v.features?.[1] ?? ''),
    FEATURE_3: feat(v.features?.[2] ?? ''),
  };
  // 값 전체를 XML 이스케이프
  for (const k of Object.keys(m)) m[k] = xmlEscape(m[k]);
  return m;
}

function fill(templatePath, outPath, map, label, tableOps = []) {
  const { order, entries } = readHwpx(templatePath);
  let xml = getSectionXml(entries);
  for (const [key, val] of Object.entries(map)) {
    xml = xml.split(`{{${key}}}`).join(val);
  }
  // 동적 행 표 반영
  for (const { tableId, rows, name } of tableOps) {
    if (!rows || rows.length === 0) {
      console.log(`  ⚠ ${name}(${tableId}) 행 0개 — 표 미변경(0개 처리는 M4). 실제 서비스라면 확인 필요.`);
      continue;
    }
    xml = setTableRows(xml, tableId, rows);
    console.log(`  ${name}(${tableId}): ${rows.length}행 반영`);
  }
  const leftover = [...new Set((xml.match(/{{[A-Z_0-9]*}}/g) || []))];
  setSectionXml(entries, xml);
  const size = writeHwpx(outPath, order, entries);
  const status = leftover.length ? `미치환 남음: ${leftover.join(', ')}` : 'OK';
  console.log(`  ${label} → ${outPath.split(/[\\/]/).pop()} (${size} bytes) ${status}`);
  return leftover.length === 0;
}

// --- main ---
const valuesPath = process.argv[2] || join(ROOT, 'fixtures', 'sample-values.json');
const outDir = process.argv[3] || join(ROOT, 'out');
const v = JSON.parse(readFileSync(valuesPath, 'utf8'));
const map = buildMap(v);

console.log(`값 파일: ${valuesPath}`);
const safe = (v.serviceName || 'service').replace(/[\\/:*?"<>|]/g, '_');
const name = (v.officerName || 'officer').replace(/[\\/:*?"<>|]/g, '_');
// 제9조 위탁 표(2057200004) 행 = processors 배열
const procRows = Array.isArray(v.processors)
  ? v.processors.map((p) => [p.name, p.task, p.retention])
  : [];
const ok1 = fill(
  join(ROOT, 'templates', 'privacy-policy.template.hwpx'),
  join(outDir, `개인정보 처리방침_${safe}_${name}.hwpx`),
  map, '개인정보 처리방침',
  [{ tableId: '2057200004', rows: procRows, name: '위탁 표' }],
);
const ok2 = fill(join(ROOT, 'templates', 'checklist.template.hwpx'), join(outDir, `필수기준 체크리스트_${safe}_${name}.hwpx`), map, '필수기준 체크리스트');

if (!ok1 || !ok2) { console.error('\n미치환 플레이스홀더가 있습니다.'); process.exit(1); }
console.log('\n완성본 생성 완료. 한글에서 열어 서식을 확인하세요.');
