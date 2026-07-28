// HWPX(=zip 컨테이너) 읽기/쓰기 유틸.
// 핵심 불변식: mimetype은 반드시 아카이브 최상단 & 무압축(STORE).
// PNG 미리보기는 이미 압축돼 있어 STORE로 둔다. 나머지는 Deflate.
// <hp:linesegarray> 등 본문은 건드리지 않고 텍스트만 치환한다.

import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// 무압축으로 저장할 엔트리(원본 예시 파일 실측 기준)
const STORE_ENTRIES = new Set(['mimetype', 'version.xml']);
const isStored = (name) => STORE_ENTRIES.has(name) || name.toLowerCase().endsWith('.png');

// 엔트리 정렬: mimetype을 항상 맨 앞으로, 그 외에는 원본 순서 유지.
function orderNames(names) {
  const rest = names.filter((n) => n !== 'mimetype');
  return names.includes('mimetype') ? ['mimetype', ...rest] : rest;
}

/** hwpx 파일을 읽어 { order, entries } 반환. entries[name] = Uint8Array */
export function readHwpx(path) {
  const buf = readFileSync(path);
  const entries = unzipSync(new Uint8Array(buf));
  return { order: orderNames(Object.keys(entries)), entries };
}

/** entries(문자/바이트) 를 hwpx로 직렬화해 파일로 쓴다. */
export function writeHwpx(path, order, entries) {
  const zipInput = {};
  for (const name of order) {
    let data = entries[name];
    if (typeof data === 'string') data = strToU8(data);
    zipInput[name] = isStored(name) ? [data, { level: 0 }] : [data, { level: 6 }];
  }
  const out = zipSync(zipInput, { mtime: new Date('1980-01-01T00:00:00Z') }); // 재현 가능한 고정 mtime
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, out);
  return out.length;
}

/** section0.xml 텍스트를 문자열로 얻는다. */
export function getSectionXml(entries, name = 'Contents/section0.xml') {
  return strFromU8(entries[name]);
}

/** section0.xml 텍스트를 교체한다(문자열 → 바이트). */
export function setSectionXml(entries, xml, name = 'Contents/section0.xml') {
  entries[name] = strToU8(xml);
}

// 문서 전역에서 사용 중인 hp:p id 의 최대값을 찾는다(새 행 id 발급 기준).
function maxParaId(xml) {
  let max = 0;
  const re = /<hp:p\b[^>]*\bid="(\d+)"/g;
  let m;
  while ((m = re.exec(xml)) !== null) max = Math.max(max, Number(m[1]));
  return max;
}

function xmlEscapeCell(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 지정한 표(tableId)의 데이터 행을 rows 로 재구성한다.
 * rows = [[셀0, 셀1, ...], ...]. 첫 데이터 행을 프로토타입으로 복제한다.
 * 헤더(첫 tr)는 유지. linesegarray 는 템플릿에서 제거된 상태를 전제로 한다.
 */
export function setTableRows(xml, tableId, rows, rowHeight = 1500) {
  const tblOpenRe = new RegExp(`<hp:tbl\\b[^>]*\\bid="${tableId}"[\\s\\S]*?>`);
  const openM = xml.match(tblOpenRe);
  if (!openM) throw new Error(`표 ${tableId} 를 찾을 수 없음`);
  const tblStart = openM.index;
  const tblEnd = xml.indexOf('</hp:tbl>', tblStart) + '</hp:tbl>'.length;
  const tbl = xml.slice(tblStart, tblEnd);

  // tr 분리
  const trRe = /<hp:tr>[\s\S]*?<\/hp:tr>/g;
  const trs = tbl.match(trRe);
  if (!trs || trs.length < 2) throw new Error(`표 ${tableId} 에 헤더+데이터 행이 부족`);
  const header = trs[0];
  const proto = trs[1]; // 첫 데이터 행 = 프로토타입

  // 프로토타입의 tc 목록
  const tcRe = /<hp:tc\b[\s\S]*?<\/hp:tc>/g;
  const protoTcs = proto.match(tcRe);
  if (!protoTcs) throw new Error(`표 ${tableId} 프로토타입 행에 tc 없음`);

  let nextId = maxParaId(xml) + 1;
  const newTrs = rows.map((cells, r) => {
    const tcs = protoTcs.map((tc, c) => {
      let out = tc;
      out = out.replace(/(<hp:t>)[\s\S]*?(<\/hp:t>)/, `$1${xmlEscapeCell(cells[c] ?? '')}$2`);
      out = out.replace(/(<hp:cellAddr\b[^>]*\browAddr=")\d+(")/, `$1${r + 1}$2`);
      out = out.replace(/(<hp:p\b[^>]*\bid=")\d+(")/g, `$1${nextId++}$2`);
      return out;
    });
    return `<hp:tr>${tcs.join('')}</hp:tr>`;
  });

  // 표 재조립
  const beforeFirstTr = tbl.slice(0, tbl.indexOf('<hp:tr>'));
  const afterLastTr = tbl.slice(tbl.lastIndexOf('</hp:tr>') + '</hp:tr>'.length);
  let newTbl = beforeFirstTr + header + newTrs.join('') + afterLastTr;

  // rowCnt, 표 높이 갱신
  const rowCnt = 1 + rows.length;
  newTbl = newTbl.replace(/(<hp:tbl\b[^>]*\browCnt=")\d+(")/, `$1${rowCnt}$2`);
  newTbl = newTbl.replace(/(<hp:sz\b[^>]*\bheight=")\d+("[^>]*heightRelTo="ABSOLUTE")/, `$1${rowCnt * rowHeight}$2`);

  return xml.slice(0, tblStart) + newTbl + xml.slice(tblEnd);
}

// linesegarray(줄바꿈 위치 캐시)를 모두 제거한다.
// 텍스트 길이가 바뀌면 stale textpos 가 실제 길이와 어긋나 한글이 "변조"로 거부한다.
// 제거하면 한글이 열 때 줄바꿈을 새로 계산한다(개행도 더 깔끔). 실측 검증됨.
export function stripLinesegarray(xml) {
  return xml.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '');
}
