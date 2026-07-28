// 원본 예시 hwpx(고유값 포함) → 플레이스홀더 템플릿 hwpx 생성.
// 치환은 "긴/구체 문자열 먼저" 순서로 적용해 부분일치 오염을 막는다.
// 각 규칙의 실제 적용 횟수를 출력하고, expect와 다르면 실패시킨다.

import { readHwpx, writeHwpx, getSectionXml, setSectionXml, stripLinesegarray } from '../lib/hwpx.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const T = (p) => join(ROOT, 'templates', p);

// 치환 규칙은 개인정보(원본 예시의 이름·이메일·전화 등)를 포함하므로
// git 제외 파일(templates/_source-map.json)에서 로드한다.
// rule: [찾을 문자열, 플레이스홀더, { privacy: n, checklist: n }] — 긴/구체 문자열 먼저.
let RULES, LEAK_TOKENS;
try {
  const map = JSON.parse(readFileSync(T('_source-map.json'), 'utf8'));
  RULES = map.rules;
  LEAK_TOKENS = map.leakTokens || [];
} catch {
  console.error('templates/_source-map.json 이 없습니다. 이 스크립트는 원본 예시(_source-*)와 함께 개발용으로만 동작합니다.');
  console.error('저장소에는 이미 생성된 templates/*.template.hwpx 가 포함되어 있으니, 문서 생성은 `node scripts/fill.mjs` 를 사용하세요.');
  process.exit(1);
}

function countOccurrences(hay, needle) {
  if (needle === '') return 0;
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

function templatize(docKey, srcPath, outPath) {
  const { order, entries } = readHwpx(srcPath);
  let xml = getSectionXml(entries);
  let ok = true;
  console.log(`\n== ${docKey} (${srcPath.split(/[\\/]/).pop()}) ==`);
  for (const [find, ph, expect] of RULES) {
    const before = countOccurrences(xml, find);
    if (before > 0) xml = xml.split(find).join(ph);
    const exp = expect[docKey];
    const mark = exp === before ? '  ✓' : '  ✗ MISMATCH';
    if (exp !== before) ok = false;
    if (before > 0 || exp > 0) {
      console.log(`${mark} [${before}/${exp}] "${find.slice(0, 28)}${find.length > 28 ? '…' : ''}" → ${ph}`);
    }
  }
  // 잔여 고유값 감지(치환 누락 조기 경보). 감지 토큰도 PII이므로 _source-map.json 에서 로드.
  for (const leak of LEAK_TOKENS) {
    const left = countOccurrences(xml, leak);
    if (left > 0) { console.log(`  ⚠ 잔여 "${leak}" ${left}건`); ok = false; }
  }
  // linesegarray 제거(길이 변화로 인한 "변조" 판정 방지 — 한글이 열 때 재계산)
  const segBefore = (xml.match(/<hp:lineseg\b/g) || []).length;
  xml = stripLinesegarray(xml);
  const segAfter = (xml.match(/<hp:lineseg\b/g) || []).length;
  console.log(`  linesegarray 제거: lineseg ${segBefore} → ${segAfter}`);
  setSectionXml(entries, xml);
  const size = writeHwpx(outPath, order, entries);
  console.log(`  → ${outPath.split(/[\\/]/).pop()} (${size} bytes) ${ok ? 'OK' : 'CHECK NEEDED'}`);
  return ok;
}

const r1 = templatize('privacy', T('_source-privacy.hwpx'), T('privacy-policy.template.hwpx'));
const r2 = templatize('checklist', T('_source-checklist.hwpx'), T('checklist.template.hwpx'));

if (!r1 || !r2) {
  console.error('\n치환 횟수 불일치 또는 잔여값 발견 — 규칙을 점검하세요.');
  process.exit(1);
}
console.log('\n템플릿 생성 완료.');
