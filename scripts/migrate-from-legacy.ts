/**
 * 현행 엑셀 → khepi-rms 이관 (초안, 2026.11.13.) — 드라이런 전용
 *
 * 실행 (Windows: npx.cmd)
 *   npx tsx scripts/migrate-from-legacy.ts --research <2_연구관리현황.xlsx> --committee <1_심의위원회현황_이관용.xlsx> --out <결과 폴더>
 *
 * 동작
 * - Firestore 에 쓰지 않음. 결과 CSV 5종 + 이관 미리보기 JSON 생성 (결과 폴더는 git 제외 위치 사용)
 * - 과제 원장(A·B·C 시트) 값을 기준으로 관리번호 단위 병합
 *   보조 시트 값이 다르면 덮어쓰지 않고 legacyNote 기록, 원장 빈 칸은 보조 시트 값으로 보충(보충 내역도 기록)
 * - 인적정보 시트(BLOCKED_SHEETS)는 읽지 않음. 위원 실명은 묶음 기준으로만 쓰고 출력은 익명화 성명만
 * - 실제 이관 방식(관리 화면 가져오기 등)은 드라이런 결과 승인 후 확정
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import {
  ALIO_FIELDS, BLOCKED_SHEETS, COMMITTEE_SHEETS, EVAL_PUBLISH_FIELDS, LEGACY_19_25_FIELDS, LEGACY_TO20_FIELDS,
  PREDECESSOR_ADD_TITLES, PREDECESSOR_FIELDS, PROJECT_SHEET_FIELDS, RESEARCH_SHEETS, SCORE_FIELDS, TRUST_SHEET_FIELDS, normHeader,
} from '../src/excel/mapping';
import {
  extractDate, formatDate, formatPeriod, normalizeDocNo, normalizeEntry, normalizeReviewNo, splitDocAndRemark, toISODate, parseDate, parseMoney, parsePeriod, parseYm, todayISO,
} from '../src/domain/fields';
import { REGIMES, compareExcelRegime, determineRegime, regimeResultLabel } from '../src/domain/regimes';
import type { ProjectInput, ProjectType } from '../src/domain/types';
import { emptyChange } from '../src/domain/changes';

/* ---------------- 인자 ---------------- */

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
if (!args.research || !args.out) {
  console.error('사용법: tsx scripts/migrate-from-legacy.ts --research <연구관리현황.xlsx> [--committee <심의위원회현황.xlsx>] --out <폴더>');
  process.exit(1);
}
const TODAY = todayISO();

/* ---------------- 셀 값 ---------------- */

type Raw = string | number | Date | null;

function cellRaw(v: ExcelJS.CellValue): Raw {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'O' : 'X';
  const o = v as unknown as Record<string, unknown>;
  if ('richText' in o) return (o.richText as { text: string }[]).map((t) => t.text).join('');
  if ('formula' in o || 'sharedFormula' in o) {
    // 계산값 없는 수식 = 빈 칸 (계산값이 잘못된 날짜(Invalid Date)인 경우 포함, 2026.12.11.)
    if (!('result' in o) || (o.result instanceof Date && Number.isNaN(o.result.getTime()))) return null;
    return cellRaw(o.result as ExcelJS.CellValue);
  }
  if ('result' in o) return cellRaw(o.result as ExcelJS.CellValue);
  if ('text' in o) return String(o.text);
  if ('error' in o) return null;
  return String(v);
}

/** 잘못된 날짜 셀(Invalid Date)은 '(잘못된 날짜)' 로 표시 */
const isoOfDate = (d: Date) => (Number.isNaN(d.getTime()) ? '(잘못된 날짜)' : d.toISOString().slice(0, 10));

/** 화면·비교용 문자열 (공백 정리) */
function text(v: Raw): string {
  if (v === null) return '';
  if (v instanceof Date) return isoOfDate(v);
  return String(v).replace(/\s+/g, ' ').trim();
}

/** 날짜로 해석 가능하면 ISO, 아니면 null */
function isoDate(v: Raw): string | null {
  if (v === null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : isoOfDate(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // 엑셀 날짜 일련번호
    return isoOfDate(new Date(Date.UTC(1899, 11, 30) + v * 86_400_000));
  }
  return parseDate(String(v).trim());
}

type Row = { rowNo: number; get: (header: string) => Raw; has: (header: string) => boolean; headers: string[] };

function readSheet(ws: ExcelJS.Worksheet, headerRow = 1): Row[] {
  const headers = ((ws.getRow(headerRow).values as ExcelJS.CellValue[]) || []).map((h) => normHeader(cellRaw(h)));
  const rows: Row[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNo) => {
    if (rowNo <= headerRow) return;
    const vals = (row.values as ExcelJS.CellValue[]).map(cellRaw);
    if (!vals.some((v) => text(v) !== '')) return;
    const byHeader = new Map<string, Raw>();
    headers.forEach((h, i) => { if (h && !byHeader.has(h)) byHeader.set(h, vals[i] ?? null); });
    rows.push({ rowNo, headers, get: (h) => byHeader.get(normHeader(h)) ?? null, has: (h) => byHeader.has(normHeader(h)) });
  });
  return rows;
}

function countRows(ws: ExcelJS.Worksheet): number {
  let n = 0;
  ws.eachRow({ includeEmpty: false }, (row) => {
    if ((row.values as ExcelJS.CellValue[]).map(cellRaw).some((v) => text(v) !== '')) n++;
  });
  return n;
}

/* ---------------- 결과 수집 ---------------- */

type Doc = Record<string, unknown>;
const projects = new Map<string, Doc>();
const legacyNotes = new Map<string, string[]>();
const sheetCounts: { 파일: string; 시트: string; 데이터행: number; 처리: string; 결과: string }[] = [];
const mismatches: { 관리번호: string; 항목: string; 원장시트: string; 원장값: string; 비교시트: string; 비교값: string; 처리: string }[] = [];
const checks: { 구분: string; 대상: string; 시트: string; 행: string; 내용: string; 조치: string }[] = [];

const ID_RE = /^[ABC]-\d{4}-\d+$/;
/** 빈 양식 행: 관리번호 수식만 있고 연도·연번이 비어 "A--" 등으로 계산된 행 */
const isBlankTemplateId = (id: string) => id === '' || /^[ABC]-*$/.test(id);
const DATE_FIELDS = new Set([
  'endDate', 'startDate', 'finalReport.submittedAt', 'publication.openDate', 'alio.eventDate', 'alio.postedAt',
  'publication.homepageRegisteredAt', 'evaluation.evalDate', 'evaluation.submittedAt', 'legacyExtra.PRISM등록일',
]);
const NUMBER_FIELDS = new Set(['year', 'seq', 'budget', 'spent', 'trust.amount']);

function getPath(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Doc)[k] : undefined), doc);
}
function setPath(doc: Doc, path: string, value: unknown) {
  const keys = path.split('.');
  let o = doc;
  for (const k of keys.slice(0, -1)) o = (o[k] ??= {}) as Doc;
  o[keys[keys.length - 1]] = value;
}

/** 필드 성격에 맞게 값 변환 (날짜·기간·금액·심의번호) */
function convert(field: string, v: Raw, ctx: { id: string; sheet: string; rowNo: number }): unknown {
  const t = text(v);
  if (t === '') return undefined;
  if (DATE_FIELDS.has(field)) return isoDate(v) ?? t; // "X"·"해당없음" 등은 원문 유지
  if (NUMBER_FIELDS.has(field)) return typeof v === 'number' ? v : parseMoney(t) ?? t;
  if (field === 'periodInitial' || field === 'periodFinal') {
    let p = parsePeriod(t);
    if (!p && /\.\./.test(t)) {
      // 오타 보정 (2026.11.13. 승인): "2025..12.10." → "2025.12.10."
      const fixed = t.replace(/\.{2,}/g, '.');
      p = parsePeriod(fixed);
      if (p) note(ctx.id, `${field === 'periodFinal' ? '연구기간(최종)' : '연구기간(최초)'} 오타 보정: "${t}" → "${formatPeriod(p)}"`);
    }
    if (!p) checks.push({ 구분: '기간 형식', 대상: ctx.id, 시트: ctx.sheet, 행: String(ctx.rowNo), 내용: `해석 불가: ${t}`, 조치: '원문 유지, 확인 필요' });
    return p ? formatPeriod(p) : t;
  }
  if (field === 'review.no') {
    const n = normalizeReviewNo(v instanceof Date ? v : t);
    if (n && n !== t) checks.push({ 구분: '심의승인번호 복원', 대상: ctx.id, 시트: ctx.sheet, 행: String(ctx.rowNo), 내용: `${t} → ${n}`, 조치: 'YYMM-NN 복원' });
    if (!n) checks.push({ 구분: '심의승인번호 형식', 대상: ctx.id, 시트: ctx.sheet, 행: String(ctx.rowNo), 내용: `해석 불가: ${t}`, 조치: '원문 유지, 확인 필요' });
    return n ?? t;
  }
  if (field === 'review.ym') {
    const ym = parseYm(t) ?? (v instanceof Date ? { y: v.getUTCFullYear(), m: v.getUTCMonth() + 1 } : null);
    return ym ? `${ym.y}.${String(ym.m).padStart(2, '0')}.` : t;
  }
  return t;
}

const cmpKey = (field: string, v: unknown) => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return String(v);
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (field === 'title') return s.replace(/\s/g, '');
  return s;
};

/** 원장 시트에 있는 항목 (원장에 칸이 없는 항목은 보조 시트 값을 그대로 사용, 보충 기록 안 함) */
const BASE_FIELDS = new Set([...Object.values(PROJECT_SHEET_FIELDS), ...Object.values(TRUST_SHEET_FIELDS), 'startDate', 'endDate']);

/** 보조 시트 값 병합: 원장 빈 칸 보충(기록) / 다르면 legacyNote (덮어쓰지 않음) */
function mergeSecondary(id: string, field: string, value: unknown, sheet: string, baseSheet: string) {
  const doc = projects.get(id)!;
  const cur = getPath(doc, field);
  const a = cmpKey(field, cur);
  const b = cmpKey(field, value);
  if (b === '' || a === b) return;
  if (a === '' && !BASE_FIELDS.has(field)) { setPath(doc, field, value); return; }
  if (a === '') {
    setPath(doc, field, value);
    mismatches.push({ 관리번호: id, 항목: field, 원장시트: baseSheet, 원장값: '(빈 칸)', 비교시트: sheet, 비교값: b, 처리: '빈 칸 보충' });
    note(id, `${field}: 원장 빈 칸 → ${sheet} 값 보충 (${b})`);
    return;
  }
  mismatches.push({ 관리번호: id, 항목: field, 원장시트: baseSheet, 원장값: a, 비교시트: sheet, 비교값: b, 처리: '원장 유지, legacyNote 기록, 화면 확인 필요' });
  note(id, `${field}: 원장 "${a}" / ${sheet} "${b}" 상이`);
  flag(id, field, `원장 "${a}" / ${sheet} "${b}" 상이, 확인 필요`);
}

/** 화면 '확인 필요' 표시용 (projects.reviewFlags) */
const reviewFlags = new Map<string, { field: string; message: string }[]>();
/** 항목별 비고 (projects.remarks: { 항목 경로: 비고 }) — 칸에 섞여 있던 메모 분리 (2026.12.11.) */
const remarks = new Map<string, Record<string, string>>();
function remark(id: string, field: string, text: string) {
  const r = remarks.get(id) ?? {};
  r[field] = r[field] ? `${r[field]} / ${text}` : text;
  remarks.set(id, r);
}
function flag(id: string, field: string, message: string) {
  if (!reviewFlags.has(id)) reviewFlags.set(id, []);
  reviewFlags.get(id)!.push({ field, message });
}

function note(id: string, msg: string) {
  if (!legacyNotes.has(id)) legacyNotes.set(id, []);
  legacyNotes.get(id)!.push(msg);
}

/* ---------------- 연구관리현황 ---------------- */

async function loadResearch(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const used = new Set<string>(Object.values(RESEARCH_SHEETS));
  const baseSheetOf = new Map<string, string>();

  // 1) 과제 원장 A·B·C
  for (const [sheet, type, fields] of [
    [RESEARCH_SHEETS.projectsA, 'A', PROJECT_SHEET_FIELDS],
    [RESEARCH_SHEETS.projectsB, 'B', PROJECT_SHEET_FIELDS],
    [RESEARCH_SHEETS.projectsC, 'C', TRUST_SHEET_FIELDS],
  ] as const) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) { checks.push({ 구분: '시트 없음', 대상: sheet, 시트: sheet, 행: '', 내용: '시트 없음', 조치: '파일 확인 필요' }); continue; }
    const rows = readSheet(ws);
    let made = 0;
    let blank = 0;
    for (const r of rows) {
      const rawId = r.get('관리번호');
      const id = text(rawId);
      if (isBlankTemplateId(id)) { blank++; continue; }
      if (!ID_RE.test(id)) {
        checks.push({ 구분: '관리번호 형식', 대상: id || '(빈 칸)', 시트: sheet, 행: String(r.rowNo), 내용: `관리번호 해석 불가 (${rawId instanceof Date ? '날짜로 저장됨' : '형식 오류'})`, 조치: '이관 제외, 수동 확인' });
        continue;
      }
      if (projects.has(id)) {
        checks.push({ 구분: '관리번호 중복', 대상: id, 시트: sheet, 행: String(r.rowNo), 내용: '같은 관리번호 행 중복', 조치: '첫 행 사용, 확인 필요' });
        continue;
      }
      if (id[0] !== type) checks.push({ 구분: '유형 불일치', 대상: id, 시트: sheet, 행: String(r.rowNo), 내용: `관리번호 유형(${id[0]})과 시트 유형(${type}) 상이`, 조치: '관리번호 기준 사용' });
      const doc: Doc = { type: id[0] as ProjectType };
      const excelDeadline: unknown[] = [];
      for (const [header, field] of Object.entries(fields)) {
        if (!r.has(header) || field === 'id') continue;
        // 심의번호 칸에 "심의X/심의O" 가 들어간 경우 심의명으로 보정 (형식 검사 전)
        if (field === 'review.no' && /^심의\s*[OX]$/i.test(text(r.get(header)))) { setPath(doc, 'reviewName', text(r.get(header)).replace(/\s/g, '')); continue; }
        const val = convert(field, r.get(header), { id, sheet, rowNo: r.rowNo });
        if (val === undefined) continue;
        if (field.startsWith('_')) { excelDeadline.push(val); continue; }
        setPath(doc, field, val);
      }
      const period = parsePeriod(String(doc.periodFinal ?? doc.periodInitial ?? ''));
      if (period) { doc.startDate = period.start; if (!doc.endDate || typeof doc.endDate !== 'string' || !/^\d{4}-/.test(doc.endDate)) doc.endDate = period.end; }
      if (period && doc.endDate && doc.endDate !== period.end) {
        mismatches.push({ 관리번호: id, 항목: 'endDate', 원장시트: sheet, 원장값: String(doc.endDate), 비교시트: `${sheet}(연구기간 최종)`, 비교값: period.end, 처리: '연구종료일 칸 유지, legacyNote 기록' });
        note(id, `연구종료일 ${doc.endDate} / 연구기간(최종) 종료 ${period.end} 상이`);
      }
      projects.set(id, doc);
      baseSheetOf.set(id, sheet);
      made++;
    }
    sheetCounts.push({ 파일: '연구관리현황', 시트: sheet, 데이터행: rows.length, 처리: '이관 (과제 원장)', 결과: `과제 ${made}건 / 빈 양식 행 ${blank}건 제외` });
  }

  // 2) 보조 시트: 평가 및 공표 / 점수 및 의견반영여부
  const excelRegime = new Map<string, { value: string; sheet: string }>();
  for (const [sheet, fields] of [
    [RESEARCH_SHEETS.evalA, EVAL_PUBLISH_FIELDS], [RESEARCH_SHEETS.evalB, EVAL_PUBLISH_FIELDS],
    [RESEARCH_SHEETS.scoreA, SCORE_FIELDS], [RESEARCH_SHEETS.scoreB, SCORE_FIELDS],
  ] as const) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) continue;
    const rows = readSheet(ws);
    let merged = 0;
    let blank = 0;
    for (const r of rows) {
      const id = text(r.get('관리번호'));
      if (isBlankTemplateId(id)) { blank++; continue; }
      if (!projects.has(id)) {
        checks.push({ 구분: '원장에 없는 관리번호', 대상: id || '(빈 칸)', 시트: sheet, 행: String(r.rowNo), 내용: '과제 원장 시트에 없음', 조치: '이관 제외, 수동 확인' });
        continue;
      }
      merged++;
      const base = baseSheetOf.get(id)!;
      for (const [header, field] of Object.entries(fields)) {
        if (!r.has(header) || field === 'id') continue;
        const val = convert(field, r.get(header), { id, sheet, rowNo: r.rowNo });
        if (val === undefined) continue;
        if (field === '_excelRegime') {
          const prev = excelRegime.get(id);
          if (prev && cmpKey('', prev.value) !== cmpKey('', val)) {
            mismatches.push({ 관리번호: id, 항목: '연구관리규정(기준)', 원장시트: prev.sheet, 원장값: prev.value, 비교시트: sheet, 비교값: String(val), 처리: '먼저 읽은 값 사용, legacyNote 기록' });
            note(id, `엑셀 규정 표기 ${prev.sheet} "${prev.value}" / ${sheet} "${val}" 상이`);
          } else if (!prev) excelRegime.set(id, { value: String(val), sheet });
          continue;
        }
        if (field === '_excelAverage') { setPath(projects.get(id)!, '_excelAverage', val); continue; }
        mergeSecondary(id, field, val, sheet, base);
      }
      // 평가자·점수 1~5
      if (fields === SCORE_FIELDS) {
        const evaluators: { name: string; score: number | null }[] = [];
        for (let i = 1; i <= 5; i++) {
          const name = text(r.get(`평가자${i}`));
          const sc = r.get(`점수${i}`);
          const score = typeof sc === 'number' ? sc : parseMoney(text(sc));
          if ((name && !/^[X-]$/i.test(name)) || score !== null) evaluators.push({ name: /^[X-]$/i.test(name) ? '' : name, score });
        }
        if (evaluators.length) setPath(projects.get(id)!, 'evaluation.evaluators', evaluators);
      }
    }
    sheetCounts.push({ 파일: '연구관리현황', 시트: sheet, 데이터행: rows.length, 처리: '이관 (보조, 관리번호 병합)', 결과: `병합 ${merged}건 / 빈 양식 행 ${blank}건 제외` });
  }

  // 2-1) 원장에 없는 과거 위탁과제 (2026.11.13. 결정: 19~25 우선, ~20(위탁) 보완)
  const legacySources: [string, Record<string, string>][] = [['19~25', LEGACY_19_25_FIELDS], ['~20(위탁)', LEGACY_TO20_FIELDS]];
  const legacyCreated = new Map<string, string[]>(); // 관리번호 → 출처 시트
  for (const [sheet, fields] of legacySources) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) continue;
    used.add(sheet);
    const rows = readSheet(ws);
    let created = 0, supplemented = 0, skipped = 0;
    for (const r of rows) {
      const id = text(r.get('관리번호'));
      if (!ID_RE.test(id)) continue;
      if (projects.has(id) && !legacyCreated.has(id)) { skipped++; continue; } // 원장 과제는 원장 기준
      const isNew = !projects.has(id);
      if (isNew) { projects.set(id, { type: id[0] as ProjectType }); baseSheetOf.set(id, sheet); legacyCreated.set(id, []); created++; } else supplemented++;
      legacyCreated.get(id)!.push(sheet);
      for (const [header, field] of Object.entries(fields)) {
        if (!r.has(header) || field === 'id') continue;
        if (field === 'review.no' && /^심의\s*[OX]$/i.test(text(r.get(header)))) { if (isNew) setPath(projects.get(id)!, 'reviewName', text(r.get(header)).replace(/\s/g, '')); continue; }
        const val = convert(field, r.get(header), { id, sheet, rowNo: r.rowNo });
        if (val === undefined) continue;
        if (isNew) setPath(projects.get(id)!, field, val);
        else mergeSecondary(id, field, val, sheet, baseSheetOf.get(id)!);
      }
    }
    sheetCounts.push({ 파일: '연구관리현황', 시트: sheet, 데이터행: rows.length, 처리: '이관 (원장 외 과거 과제)', 결과: `신규 ${created}건 / 보완 ${supplemented}건 / 원장 과제 ${skipped}건 제외` });
  }
  // 계약공람: 엑셀 칸에 공문번호가 적힌 경우 → notice "O" + noticeDocNo (2026.12.10.)
  for (const [id, d] of projects) {
    const n = getPath(d, 'contract.notice');
    if (typeof n !== 'string' || ['O', 'X', '해당없음', '○'].includes(n.trim())) {
      if (n === '○') setPath(d, 'contract.notice', 'O');
      continue;
    }
    if (/-\s*\d+/.test(n)) {
      setPath(d, 'contract.notice', 'O');
      setPath(d, 'contract.noticeDocNo', n);
      note(id, `계약공람 칸 공문번호 → 기록물번호 이동 ("${n}"), 계약공람 O`);
    } else {
      flag(id, 'contract.notice', `계약공람 "${n}" / O·X·해당없음 아님, 확인 필요`);
      checks.push({ 구분: '계약공람 값', 대상: id, 시트: baseSheetOf.get(id) ?? '-', 행: '', 내용: `"${n}" (O·X·해당없음 아님)`, 조치: '원문 유지, 확인 필요' });
    }
  }

  for (const [id, sheets] of legacyCreated) {
    const d = projects.get(id)!;
    const period = parsePeriod(String(d.periodFinal ?? ''));
    if (period) { d.startDate ??= period.start; if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.endDate ?? ''))) d.endDate = period.end; }
    note(id, `원장 외 시트에서 이관(${sheets.join(', ')})`);
  }

  // 2-2) 전임자 시트 지정 과제 신규 생성 (관리번호 신규 부여)
  const prevSheet = wb.worksheets.find((w) => w.name.startsWith('전임자'));
  if (prevSheet) {
    for (const r of readSheet(prevSheet)) {
      const title = text(r.get('연구과제명'));
      if (!PREDECESSOR_ADD_TITLES.some((t) => title.replace(/\s/g, '') === t.replace(/\s/g, ''))) continue;
      const year = Number(text(r.get('연도'))) || 0;
      const type: ProjectType = text(r.get('연구수행유형')).includes('수탁') ? 'C' : text(r.get('연구수행유형')).includes('내부') ? 'A' : 'B';
      const maxSeq = [...projects.keys()].filter((k) => k.startsWith(`${type}-${year}-`)).reduce((m, k) => Math.max(m, Number(k.split('-')[2])), 0);
      const id = `${type}-${year}-${maxSeq + 1}`;
      const doc: Doc = { type, seq: maxSeq + 1 };
      for (const [header, field] of Object.entries(PREDECESSOR_FIELDS)) {
        if (!r.has(header)) continue;
        const val = convert(field, r.get(header), { id, sheet: prevSheet.name, rowNo: r.rowNo });
        if (val !== undefined) setPath(doc, field, val);
      }
      const period = parsePeriod(String(doc.periodFinal ?? ''));
      if (period) { doc.startDate = period.start; doc.endDate = period.end; }
      projects.set(id, doc);
      baseSheetOf.set(id, prevSheet.name);
      note(id, `전임자 시트(${r.rowNo}행)에서 이관, 관리번호 신규 부여 / 확인 필요`);
      flag(id, 'id', `관리번호 ${id} 신규 부여 (전임자 시트 ${r.rowNo}행) / 확인 필요`);
      checks.push({ 구분: '관리번호 신규 부여', 대상: id, 시트: prevSheet.name, 행: String(r.rowNo), 내용: `${title} → ${id} (${year}년 ${type} 마지막 연번 ${maxSeq} + 1)`, 조치: '확인 필요' });
    }
  }

  // 3) 알리오공시 — 연도+연구과제명으로 대응
  const alioWs = wb.getWorksheet(RESEARCH_SHEETS.alio);
  if (alioWs) {
    const rows = readSheet(alioWs);
    let matched = 0;
    const titleKey = (t: unknown) => String(t ?? '').replace(/\s/g, '');
    const manual = new Map<number, string>(String(args['alio-map'] ?? '').split(',').filter(Boolean).map((p) => {
      const [row, id] = p.split('=').map((x) => x.trim());
      return [Number(row), id] as [number, string];
    }));
    const unlinked = new Map<number, string>(String(args['alio-unlinked'] ?? '').split(',').filter(Boolean).map((p) => {
      const [row, id] = p.split('=').map((x) => x.trim());
      return [Number(row), id] as [number, string];
    }));
    for (const r of rows) {
      const title = titleKey(text(r.get('연구과제명')));
      const year = text(r.get('연도'));
      const forced = manual.get(r.rowNo);
      const cand = unlinked.get(r.rowNo);
      if (cand) {
        // 연결하지 않고 이관 (2026.12.11. 결정): 후보 과제에 확인 필요 표시, 연결은 앱에서
        if (projects.has(cand)) flag(cand, 'alio', `알리오공시 ${r.rowNo}행 "${text(r.get('연구과제명')).slice(0, 30)}" 미연결 (연도·연번 일치 후보) / 앱에서 연결 확인`);
        checks.push({ 구분: '알리오공시 미연결', 대상: cand, 시트: RESEARCH_SHEETS.alio, 행: String(r.rowNo), 내용: `과제명 상이 "${text(r.get('연구과제명')).slice(0, 40)}"`, 조치: '연결하지 않음, 확인 필요 표시' });
        continue;
      }
      const hits = forced && projects.has(forced)
        ? [[forced, projects.get(forced)!] as [string, Doc]]
        : [...projects.entries()].filter(([, d]) => titleKey(d.title) === title && (!year || String(d.year) === year));
      if (forced) note(forced, `알리오공시 ${r.rowNo}행 수동 연결 (과제명 "${text(r.get('연구과제명'))}")`);
      if (hits.length !== 1) {
        checks.push({ 구분: '알리오공시 미대응', 대상: text(r.get('연구과제명')).slice(0, 40), 시트: RESEARCH_SHEETS.alio, 행: String(r.rowNo), 내용: hits.length ? `같은 과제명 ${hits.length}건` : '과제명 일치 과제 없음', 조치: '수동 대응 필요' });
        continue;
      }
      matched++;
      const [id] = hits[0];
      for (const [header, field] of Object.entries(ALIO_FIELDS)) {
        if (['year', 'seq', 'title'].includes(field) || !r.has(header)) continue;
        const val = convert(field, r.get(header), { id, sheet: RESEARCH_SHEETS.alio, rowNo: r.rowNo });
        if (val !== undefined) mergeSecondary(id, field, val, RESEARCH_SHEETS.alio, baseSheetOf.get(id)!);
      }
    }
    sheetCounts.push({ 파일: '연구관리현황', 시트: RESEARCH_SHEETS.alio, 데이터행: rows.length, 처리: '이관 (보조, 과제명 대응)', 결과: `대응 ${matched}건 / 미대응 ${rows.length - matched}건 (미연결 지정 ${unlinked.size}건 포함)` });
  }

  // 4) 심의개최 — 연구심의위원회 회의 (심의정보(연심)과 병합) / 5) 심의현황 — 심의 상세
  const meetingRows = wb.getWorksheet(RESEARCH_SHEETS.meetings) ? readSheet(wb.getWorksheet(RESEARCH_SHEETS.meetings)!) : [];
  const reviewRows = wb.getWorksheet(RESEARCH_SHEETS.reviews) ? readSheet(wb.getWorksheet(RESEARCH_SHEETS.reviews)!) : [];

  // 나머지 시트: 참고·미이관
  for (const ws of wb.worksheets) {
    if (used.has(ws.name)) continue;
    sheetCounts.push({ 파일: '연구관리현황', 시트: ws.name, 데이터행: countRows(ws), 처리: '미이관 (참고·과거 자료)', 결과: '-' });
  }
  // 전임자 시트 관리번호(날짜 저장) 건수 — 지시서 14장
  const prevWs = wb.worksheets.find((w) => w.name.startsWith('전임자'));
  if (prevWs) {
    const bad = readSheet(prevWs).filter((r) => !ID_RE.test(text(r.get('관리번호'))));
    if (bad.length) checks.push({ 구분: '전임자 시트 관리번호', 대상: `${bad.length}행`, 시트: prevWs.name, 행: '', 내용: '관리번호 칸이 날짜(심의번호) 형식 → 과제와 연결 불가', 조치: '미이관, 필요 시 수동 확인' });
  }

  return { meetingRows, reviewRows, excelRegime };
}

/* ---------------- 심의위원회현황 ---------------- */

type Meeting = Doc & { date: string };
const committee = {
  research: { members: new Map<string, Doc>(), meetings: [] as Meeting[], reviews: [] as Doc[] },
  irb: { members: new Map<string, Doc>(), meetings: [] as Meeting[], reviews: [] as Doc[] },
};

/** 성명 익명화: 홍길동 → 홍○동, 남궁길동 → 남○○동, 이린 → 이○ */
export function maskName(name: string): string {
  const n = name.trim();
  if (n.length <= 1) return n;
  if (n.length === 2) return `${n[0]}○`;
  return `${n[0]}${'○'.repeat(n.length - 2)}${n[n.length - 1]}`;
}

/** "2020. 1. 30. ~ 2. 3." → 시작일 ISO */
function meetingStart(v: Raw, year?: Raw): string | null {
  const d = isoDate(v);
  if (d) return d;
  const t = text(v);
  const m = /(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})/.exec(t);
  if (m) return parseDate(`${m[1]}.${m[2]}.${m[3]}`);
  void year;
  return null;
}

const num = (v: Raw) => (typeof v === 'number' ? v : parseMoney(text(v)));

async function loadCommittee(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const used = new Set<string>(Object.values(COMMITTEE_SHEETS));

  for (const ws of wb.worksheets) {
    if (BLOCKED_SHEETS.includes(ws.name)) {
      checks.push({ 구분: '인적정보 시트 발견', 대상: ws.name, 시트: ws.name, 행: '', 내용: '정보보안 확인 전 이관 금지 시트 포함', 조치: '읽지 않음 (제외 사본 재확인 필요)' });
      sheetCounts.push({ 파일: '심의위원회현황', 시트: ws.name, 데이터행: 0, 처리: '차단 (인적정보, 읽지 않음)', 결과: '-' });
    }
  }

  // 위원 명단: "이름 (소속)" → 익명화 성명·소속·임기 (실명은 출력하지 않음)
  const roster = wb.getWorksheet(COMMITTEE_SHEETS.roster);
  if (roster) {
    const rows = readSheet(roster);
    for (const r of rows) {
      const cmt = text(r.get('위원회명')).includes('생명윤리') ? 'irb' : 'research';
      const raw = text(r.get('위원명단'));
      const m = /^([^()]+?)\s*(?:\(([^)]*)\))?$/.exec(raw);
      const realName = (m?.[1] ?? raw).trim();
      if (!realName) continue;
      const key = realName; // 메모리 안 묶음 기준만
      const map = committee[cmt].members;
      const doc = map.get(key) ?? { nameMasked: maskName(realName), org: '', terms: [] as string[], role: '위원', note: [] as string[] };
      if (m?.[2]) doc.org = m[2].trim();
      (doc.terms as string[]).push(text(r.get('임기')));
      const remark = text(r.get('비고'));
      if (remark.includes('위원장')) doc.role = '위원장';
      if (remark && !remark.includes('위원장')) (doc.note as string[]).push(remark);
      map.set(key, doc);
    }
    sheetCounts.push({ 파일: '심의위원회현황', 시트: COMMITTEE_SHEETS.roster, 데이터행: rows.length, 처리: '이관 (위원, 익명화 성명만)', 결과: `연구심의 ${committee.research.members.size}명 / IRB ${committee.irb.members.size}명` });
  }

  // 회의
  for (const [sheet, cmt] of [[COMMITTEE_SHEETS.meetingsIrb, 'irb'], [COMMITTEE_SHEETS.meetingsResearch, 'research']] as const) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) continue;
    const rows = readSheet(ws);
    let noDate = 0;
    for (const r of rows) {
      if (!text(r.get('개최일자'))) { noDate++; continue; } // 일자 없는 행(합계·메모 등)
      const date = meetingStart(r.get('개최일자'));
      if (!date) {
        checks.push({ 구분: '회의 일자 형식', 대상: text(r.get('개최일자')) || '(빈 칸)', 시트: sheet, 행: String(r.rowNo), 내용: '개최일자 해석 불가', 조치: '이관 제외, 확인 필요' });
        continue;
      }
      const results: Record<string, number> = {};
      for (const k of ['승인', '시정승인', '조건부승인', '조건부 승인', '보완 후 재심의', '반려', '심의면제', '재심의']) {
        const v = num(r.get(k));
        if (v !== null) results[k.replace(/\s/g, '')] = v;
      }
      committee[cmt].meetings.push({
        year: num(r.get('연도')), date, dateText: text(r.get('개최일자')),
        chairAttended: text(r.get('위원장 참석여부')), enrolled: num(r.get('재적')), attended: num(r.get('참석자수')), absent: num(r.get('불참석자수')),
        attendeesMasked: text(r.get('참석자 현황(익명)')), // 실명 칸(참석자 현황)은 이관 안 함
        mode: text(r.get('회의 대면/서면')), place: text(r.get('회의장소')),
        agendaCount: num(r.get('안건수')), agendaTitles: text(r.get('안건명')), resultText: text(r.get('회의결과')), results,
        fee: num(r.get('총액')), minutes: text(r.get('회의록 작성여부')), docNo: '', source: sheet,
      });
    }
    sheetCounts.push({ 파일: '심의위원회현황', 시트: sheet, 데이터행: rows.length, 처리: '이관 (회의)', 결과: `회의 ${committee[cmt].meetings.length}건 / 일자 없는 행 ${noDate}건 제외` });
  }

  // IRB 심의 상세 (심의위원 실명 → 익명화)
  const det = wb.getWorksheet(COMMITTEE_SHEETS.reviewsIrb);
  if (det) {
    const rows = readSheet(det);
    for (const r of rows) {
      committee.irb.reviews.push({
        year: num(r.get('연도')), meeting: text(r.get('회차(일자)')), kind: text(r.get('구분')),
        projectTitle: text(r.get('연구과제명')), pi: text(r.get('연구책임자')),
        reviewerMasked: text(r.get('심의위원')) ? maskName(text(r.get('심의위원'))) : '', result: text(r.get('심의결과')),
      });
    }
    sheetCounts.push({ 파일: '심의위원회현황', 시트: COMMITTEE_SHEETS.reviewsIrb, 데이터행: rows.length, 처리: '이관 (IRB 심의 상세, 심의위원 익명화)', 결과: `심의 ${rows.length}건` });
  }

  for (const ws of wb.worksheets) {
    if (used.has(ws.name) || BLOCKED_SHEETS.includes(ws.name)) continue;
    sheetCounts.push({ 파일: '심의위원회현황', 시트: ws.name, 데이터행: countRows(ws), 처리: '미이관 (참고·파생 자료)', 결과: '-' });
  }
}

/* ---------------- 실행 ---------------- */

function csv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n') + '\r\n';
}

async function main() {
  const out = args.out;
  mkdirSync(out, { recursive: true });

  const { meetingRows, reviewRows, excelRegime } = await loadResearch(args.research);
  if (args.committee) await loadCommittee(args.committee);

  // 심의개최(연구관리현황) ↔ 심의정보(연심) 병합
  let added = 0;
  for (const r of meetingRows) {
    const date = meetingStart(r.get('개최일자'));
    if (!date) { checks.push({ 구분: '회의 일자 형식', 대상: text(r.get('개최일자')), 시트: RESEARCH_SHEETS.meetings, 행: String(r.rowNo), 내용: '개최일자 해석 불가', 조치: '확인 필요' }); continue; }
    const hit = committee.research.meetings.find((m) => m.date === date);
    const docNo = text(r.get('근거'));
    if (hit) {
      hit.docNo = docNo;
      const a = text(r.get('대면/비대면'));
      const b = String(hit.mode ?? '');
      if (a && b && a.replace(/비대면/, '서면') !== b) {
        mismatches.push({ 관리번호: `회의 ${date}`, 항목: '회의 방식', 원장시트: COMMITTEE_SHEETS.meetingsResearch, 원장값: b, 비교시트: RESEARCH_SHEETS.meetings, 비교값: a, 처리: '심의정보(연심) 값 유지' });
      }
    } else {
      added++;
      committee.research.meetings.push({ date, dateText: text(r.get('개최일자')), year: num(r.get('연도')), mode: text(r.get('대면/비대면')), docNo, source: RESEARCH_SHEETS.meetings });
      checks.push({ 구분: '회의 목록 차이', 대상: date, 시트: RESEARCH_SHEETS.meetings, 행: String(r.rowNo), 내용: '심의정보(연심)에 없는 회의', 조치: '회의로 추가 (확인 필요)' });
    }
  }
  sheetCounts.push({ 파일: '연구관리현황', 시트: RESEARCH_SHEETS.meetings, 데이터행: meetingRows.length, 처리: '이관 (연구심의 회의, 심의정보(연심)과 병합)', 결과: `일치 ${meetingRows.length - added}건 / 추가 ${added}건` });

  // 심의현황 → 연구심의 심의 상세 (심의승인번호로 과제 연결)
  let linked = 0;
  for (const r of reviewRows) {
    const rawNo = r.get('심의승인번호');
    const no = rawNo ? normalizeReviewNo(rawNo instanceof Date ? rawNo : text(rawNo)) : null;
    const project = no ? [...projects.entries()].find(([, d]) => getPath(d, 'review.no') === no) : undefined;
    if (project) {
      linked++;
      const pr = text(getPath(project[1], 'review.result') as Raw ?? null);
      const rr = text(r.get('최초 심의결과'));
      if (pr && rr && pr.replace(/\s/g, '') !== rr.replace(/\s/g, '')) {
        mismatches.push({ 관리번호: project[0], 항목: 'review.result', 원장시트: '과제 원장', 원장값: pr, 비교시트: RESEARCH_SHEETS.reviews, 비교값: rr, 처리: '원장 유지, legacyNote 기록' });
        note(project[0], `심의결과 원장 "${pr}" / 심의현황 "${rr}" 상이`);
      }
    }
    committee.research.reviews.push({
      year: num(r.get('연도')), month: num(r.get('월')), projectTitle: text(r.get('심의신청명')), result: text(r.get('최초 심의결과')),
      reviewNo: no ?? text(rawNo), note: text(r.get('비고')), projectId: project?.[0] ?? null,
    });
  }
  sheetCounts.push({ 파일: '연구관리현황', 시트: RESEARCH_SHEETS.reviews, 데이터행: reviewRows.length, 처리: '이관 (연구심의 심의 상세)', 결과: `과제 연결 ${linked}건 / 미연결 ${reviewRows.length - linked}건` });

  // 공문번호 표준 형식 정리 (2026.12.10.): 끝 "호" 제거 등 자동 처리, legacyNote 기록 안 함
  const DOC_FIELDS = ['reports.kickoff', 'reports.interim', 'reports.final', 'evaluation.resultDoc', 'finalReport.docNo',
    'finalReport.status', 'finalReport.delayDocNo', 'contract.noticeDocNo', 'change.basis', 'alio.basis', 'checklist'];
  let docFixed = 0, docKept = 0, docBad = 0, docSplit = 0;
  const fixDoc = (v: unknown): { value: unknown; bad?: string } => {
    if (typeof v !== 'string' || !v.trim()) return { value: v };
    const r = normalizeDocNo(v);
    if (r.status === 'ok') { if (r.value !== v) docFixed++; else docKept++; return { value: r.value }; }
    if (r.status === 'invalid') { docBad++; return { value: v, bad: r.message }; }
    return { value: v };
  };
  // 외부 기관 문서로 인정 (2026.12.11. 결정): 원문 유지, 확인 필요 제외, 화면 "외부 기관 문서" 표시 (projects.externalDocs)
  const EXTERNAL_DOCS: Record<string, string[]> = { 'B-2024-2': ['reports.kickoff', 'reports.interim'] };
  let docExternal = 0;
  for (const [id, d] of projects) {
    for (const f of DOC_FIELDS) {
      const cur = getPath(d, f);
      const { value, bad } = fixDoc(cur);
      if (bad && EXTERNAL_DOCS[id]?.includes(f)) {
        docBad--; docExternal++;
        d.externalDocs = [...((d.externalDocs as string[] | undefined) ?? []), f];
        checks.push({ 구분: '외부 기관 문서', 대상: id, 시트: '-', 행: f, 내용: `"${String(cur).slice(0, 60)}"`, 조치: '원문 유지, 외부 기관 문서로 인정 (조치 없음)' });
        continue;
      }
      if (bad) {
        // 공문번호 + 메모 혼합 → 공문번호는 칸에, 나머지는 비고로 (2026.12.11. 결정)
        const sp = splitDocAndRemark(String(cur));
        if (sp) {
          docBad--; docSplit++;
          setPath(d, f, sp.doc);
          if (sp.remark) remark(id, f, sp.remark);
          note(id, `${f} 공문번호·메모 분리: "${String(cur)}" → "${sp.doc}" / 비고 "${sp.remark}"`);
          checks.push({ 구분: '공문번호·메모 분리', 대상: id, 시트: '-', 행: f, 내용: `"${String(cur).slice(0, 60)}" → "${sp.doc}" / 비고 "${sp.remark}"`, 조치: '자동 분리, 조치 없음' });
        } else {
          // 특수·오타·외부기관 공문 등: 원문 유지 + 확인 필요 표시
          flag(id, f, `"${String(cur).slice(0, 40)}" / ${bad}`);
          checks.push({ 구분: '공문번호 형식', 대상: id, 시트: '-', 행: f, 내용: `"${String(cur).slice(0, 60)}" / ${bad}`, 조치: '원문 유지, 확인 필요 표시' });
        }
      } else if (value !== cur) setPath(d, f, value);
    }
  }
  for (const c of ['research', 'irb'] as const) {
    for (const m of committee[c].meetings) {
      const { value, bad } = fixDoc(m.docNo);
      if (bad) checks.push({ 구분: '공문번호 형식', 대상: `회의 ${m.date}`, 시트: String(m.source ?? ''), 행: 'docNo', 내용: `"${String(m.docNo).slice(0, 60)}" / ${bad}`, 조치: '원문 유지, 확인 필요' });
      else m.docNo = value as string;
    }
  }
  sheetCounts.push({ 파일: '-', 시트: '(공문번호 정리)', 데이터행: docFixed + docKept + docBad, 처리: '표준 형식 부서명-번호(YYYY.MM.DD.)', 결과: `정리 ${docFixed}건 / 이미 표준·상태값 ${docKept}건 / 공문번호·메모 분리 ${docSplit}건 / 외부 기관 문서 ${docExternal}건 / 해석 불가 ${docBad}건(확인 필요 표시)` });
  console.log(`공문번호: 정리 ${docFixed} / 이미 표준·상태값 ${docKept} / 분리 ${docSplit} / 외부 기관 문서 ${docExternal} / 해석 불가 ${docBad}`);

  // 심의승인번호 칸의 메모 → 비고 이동, 승인번호 비움, 확인 필요 표시 (2026.12.11. 결정, B-2019-2)
  //   결정된 과제만 처리 (B-2023-8·9 "보건복지부 연구심의" 동일 처리, 2026.12.11. 결정)
  const REVIEW_NO_TO_REMARK = new Set(['B-2019-2', 'B-2023-8', 'B-2023-9']);
  for (const [id, d] of projects) {
    const no = getPath(d, 'review.no');
    if (!REVIEW_NO_TO_REMARK.has(id)) continue;
    if (typeof no !== 'string' || !no.trim() || normalizeReviewNo(no) || ['X', 'x', '-', '해당없음'].includes(no.trim())) continue;
    remark(id, 'review.no', no);
    setPath(d, 'review.no', '');
    flag(id, 'review.no', `심의승인번호 칸 메모 "${no.slice(0, 30)}" → 비고 이동, 승인번호 확인 필요`);
    note(id, `심의승인번호 칸 메모 → 비고 이동: "${no}"`);
    checks.push({ 구분: '심의승인번호 칸 메모', 대상: id, 시트: '-', 행: 'review.no', 내용: `"${no}"`, 조치: '비고 이동, 승인번호 비움, 확인 필요 표시' });
  }
  // 심의 개최연월 칸 메모도 같은 처리 (B-2023-8·9 "보건복지부 연구심의", 2026.12.11. 결정)
  for (const id of ['B-2023-8', 'B-2023-9']) {
    const d = projects.get(id);
    const ym = d ? getPath(d, 'review.ym') : undefined;
    if (!d || typeof ym !== 'string' || !ym.trim() || parseYm(ym)) continue;
    remark(id, 'review.ym', ym);
    setPath(d, 'review.ym', '');
    flag(id, 'review.ym', `심의 개최연월 칸 메모 "${ym.slice(0, 30)}" → 비고 이동, 개최연월 확인 필요`);
    note(id, `심의 개최연월 칸 메모 → 비고 이동: "${ym}"`);
    checks.push({ 구분: '심의 개최연월 칸 메모', 대상: id, 시트: '-', 행: 'review.ym', 내용: `"${ym}"`, 조치: '비고 이동, 개최연월 비움, 확인 필요 표시' });
  }

  // 변경 기록 (2026.12.11. 승인·결정): 엑셀 "연구과제변경/통보"·"변경근거" → changes
  //   공문 1건당 1회차, 회차별 통보일 = 공문 시행일 / 변경 항목은 비우고 확인 필요 표시
  //   구분 판단 불가 → 확인 필요 / 변경 없음: "해당없음"·변경근거 "X" → changeStatus "해당없음", 빈 칸 → "미입력"
  let chProjects = 0, chRounds = 0, chNa = 0, chBlank = 0, chUnknown = 0;
  for (const [id, d] of projects) {
    const ch = d.change as { status?: string; basis?: string } | undefined;
    delete d.change;
    const status = (ch?.status ?? '').trim();
    const basis = (ch?.basis ?? '').trim();
    const noBasis = !basis || /^(x|-|해당없음|해당 없음)$/i.test(basis);
    const statusNa = /^(x|해당없음|해당 없음)$/i.test(status);
    if ((!status || statusNa || status === '-') && noBasis) {
      d.changes = [];
      // 변경근거 "X" = 변경 없음으로 판단 (2026.12.11. 결정: 2019~2024 과제 45건, 변경/통보 칸 미사용 시기)
      if (statusNa || /^(x|해당없음|해당 없음)$/i.test(basis)) { d.changeStatus = '해당없음'; chNa++; } else { d.changeStatus = '미입력'; chBlank++; }
      continue;
    }
    const kind = status === '통보' ? '통보' : status === '심의' ? '심의' : '';
    const docs = noBasis ? [''] : basis.split(/\s*,\s*/).filter(Boolean);
    d.changes = docs.map((doc, k) => {
      const dt = doc ? extractDate(doc) : null;
      return {
        ...emptyChange(k + 1), kind,
        date: kind !== '심의' && dt ? formatDate(dt.iso) : '',
        noticeDocNo: kind !== '심의' ? doc : '',
        resultDocNo: kind === '심의' ? doc : '',
        note: `이관: 엑셀 연구과제변경/통보 "${status || '(빈 칸)'}"${docs.length > 1 ? ` · 변경근거 ${docs.length}건 중 ${k + 1}번째` : ''}`,
        by: 'migration', at: formatDate(TODAY),
      };
    });
    d.changeStatus = '있음';
    chProjects++; chRounds += docs.length;
    flag(id, 'changes', `변경 기록 ${docs.length}회차 변경 항목 미기재 / 앱에서 항목 선택 시 구분 자동 지정`);
    checks.push({ 구분: '변경 기록 이관', 대상: id, 시트: '-', 행: 'changes', 내용: `변경/통보 "${status}" / 공문 ${docs.length}건 → ${docs.length}회차`, 조치: '변경 항목 비움, 확인 필요 표시' });
    if (!kind) {
      chUnknown++;
      flag(id, 'changes', `변경 기록 구분 판단 불가 (엑셀 변경/통보 "${status || '(빈 칸)'}")`);
      checks.push({ 구분: '변경 기록 구분', 대상: id, 시트: '-', 행: 'changes', 내용: `변경/통보 "${status}" / 변경근거 "${basis.slice(0, 50)}"`, 조치: '구분 비움, 확인 필요 표시' });
    }
  }
  sheetCounts.push({ 파일: '-', 시트: '(변경 기록)', 데이터행: projects.size, 처리: '엑셀 변경/통보·변경근거 → changes (공문 1건당 1회차)', 결과: `변경 있음 ${chProjects}과제 ${chRounds}회차 / 해당없음 ${chNa}건 / 미입력 ${chBlank}건 / 구분 판단 불가 ${chUnknown}건` });
  console.log(`변경 기록: ${chProjects}과제 ${chRounds}회차 / 해당없음 ${chNa} / 미입력 ${chBlank} / 구분 불가 ${chUnknown}`);

  // IRB 심의 상세 "회차(일자)" + 연도 → 회의 개최일 연결 (2026.12.11. 결정): 원문 유지, 연결 실패만 확인 필요
  {
    let linked = 0, failed = 0;
    const irbDates = committee.irb.meetings.map((m) => m.date); // 이 시점은 ISO
    for (const r of committee.irb.reviews) {
      const raw = String(r.meeting ?? '');
      const y = Number(r.year);
      const m = /\(\s*(\d{1,2})\s*\.\s*(\d{1,2})/.exec(raw) ?? /(\d{1,2})\s*\.\s*(\d{1,2})/.exec(raw);
      const iso = y && m ? parseDate(`${y}.${m[1]}.${m[2]}`) : null;
      let hit = iso && irbDates.includes(iso) ? iso : null;
      if (!hit && y) {
        // 일자 해석 불가 시 같은 연월 회의가 하나뿐이면 연결
        const mo = /^(\d{1,2})\s*월/.exec(raw)?.[1];
        const same = mo ? irbDates.filter((d) => d.startsWith(`${y}-${mo.padStart(2, '0')}`)) : [];
        if (same.length === 1) hit = same[0];
      }
      if (hit) { r.meetingDate = formatDate(hit); linked++; }
      else {
        failed++;
        checks.push({ 구분: 'IRB 심의 회의 연결', 대상: `${y || '?'}년 ${raw}`, 시트: COMMITTEE_SHEETS.reviewsIrb, 행: '', 내용: `"${String(r.projectTitle ?? '').slice(0, 30)}" / 같은 개최일 회의 없음`, 조치: '원문 유지, 확인 필요' });
      }
    }
    sheetCounts.push({ 파일: '심의위원회현황', 시트: `${COMMITTEE_SHEETS.reviewsIrb} (회의 연결)`, 데이터행: committee.irb.reviews.length, 처리: '회차(일자)+연도 → 회의 개최일 연결', 결과: `연결 ${linked}건 / 실패 ${failed}건(확인 필요)` });
    console.log(`IRB 심의 회의 연결: ${linked} / 실패 ${failed}`);
  }

  // 날짜 표준 형식 일괄 정리 (2026.12.11.): 저장값 날짜 "YYYY.MM.DD." / 기간 "YYYY.MM.DD.~YYYY.MM.DD." / 연월 "YYYY.MM."
  //   해석 불가 값은 원문 유지 + 확인 필요 목록·표시
  const dateStat = new Map<string, { fixed: number; kept: number; status: number; split: number; bad: number }>();
  const stat = (k: string) => dateStat.get(k) ?? (dateStat.set(k, { fixed: 0, kept: 0, status: 0, split: 0, bad: 0 }), dateStat.get(k)!);
  const DATE_STATUS = new Set(['o', 'x', '-', '해당없음', '해당 없음', '진행중', '진행 중', '미실시', '미제출', '메모보고']);
  const LABEL: Record<string, string> = {
    startDate: '연구시작일', endDate: '연구종료일', periodInitial: '연구기간(최초)', periodFinal: '연구기간(최종)', 'review.ym': '심의 개최연월',
    'finalReport.submittedAt': '최종보고서 제출일', 'publication.openDate': '공개전환일', 'alio.eventDate': '알리오 사유발생일',
    'alio.postedAt': '알리오 공시일', 'publication.homepageRegisteredAt': '홈페이지 등록일', 'evaluation.evalDate': '평가일',
    'evaluation.submittedAt': '평가결과서 제출일', 'legacyExtra.PRISM등록일': 'PRISM 등록일',
  };
  const fixDateField = (id: string, d: Doc, f: string, kind: 'date' | 'period' | 'ym') => {
    const cur = getPath(d, f);
    if (cur === undefined || cur === null || cur === '') return;
    const raw = String(cur).trim();
    const st = stat(LABEL[f] ?? f);
    if (DATE_STATUS.has(raw.toLowerCase())) { st.status++; return; }
    const r = normalizeEntry(kind, raw);
    if (r.status === 'ok') { if (r.value !== raw) { st.fixed++; setPath(d, f, r.value); } else st.kept++; return; }
    // 날짜 + 메모 혼합: "2022-03-04 (연구통계팀 사전 협의 후 제출)" → 날짜는 칸에, 나머지는 비고
    const m = kind === 'date' ? /^(\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?)\s*(.+)$/.exec(raw) : null;
    const head = m ? normalizeEntry('date', m[1]) : null;
    if (m && head?.status === 'ok') {
      st.split++;
      setPath(d, f, head.value);
      const rest = m[2].replace(/^\((.*)\)$/, '$1').trim();
      remark(id, f, rest);
      checks.push({ 구분: '날짜·메모 분리', 대상: id, 시트: '-', 행: LABEL[f] ?? f, 내용: `"${raw}" → "${head.value}" / 비고 "${rest}"`, 조치: '자동 분리, 조치 없음' });
      return;
    }
    st.bad++;
    const msg = r.status === 'invalid' ? r.message : '해석 불가';
    flag(id, f, `"${raw.slice(0, 40)}" / ${msg}`);
    checks.push({ 구분: '날짜 형식', 대상: id, 시트: '-', 행: LABEL[f] ?? f, 내용: `"${raw.slice(0, 60)}" / ${msg}`, 조치: '원문 유지, 확인 필요 표시' });
  };
  for (const [id, d] of projects) {
    for (const f of ['startDate', 'endDate', ...DATE_FIELDS]) fixDateField(id, d, f, 'date');
    for (const f of ['periodInitial', 'periodFinal']) fixDateField(id, d, f, 'period');
    fixDateField(id, d, 'review.ym', 'ym');
  }
  // 심의위원회: 회의 개최일(기간형 서면회의 포함)·위원 임기
  for (const c of ['research', 'irb'] as const) {
    for (const m of committee[c].meetings) {
      const st = stat('회의 개최일');
      m.date = formatDate(m.date); // 시작일 (정렬·연결 기준)
      const raw = String(m.dateText ?? '').trim();
      const r = normalizeEntry('dateOrPeriod', raw);
      if (r.status === 'ok') { if (r.value !== raw) st.fixed++; else st.kept++; m.dateText = r.value; }
      else {
        st.bad++;
        checks.push({ 구분: '날짜 형식', 대상: `회의 ${m.date}`, 시트: String(m.source ?? ''), 행: '개최일', 내용: `"${raw}" / ${r.status === 'invalid' ? r.message : '해석 불가'}`, 조치: '원문 유지, 확인 필요' });
      }
    }
    for (const mem of committee[c].members.values()) {
      const terms = (mem.terms as string[]).map((t) => {
        // 날짜 기간·연월 기간(표준 5번째)·연도만(→ 1~12월)·끝 없음(현 임기 "YYYY.MM.~") (2026.12.11. 결정)
        const st = stat('위원 임기');
        const r = normalizeEntry('term', t);
        if (r.status === 'ok') { if (r.value !== t) st.fixed++; else st.kept++; return r.value; }
        st.bad++;
        checks.push({ 구분: '날짜 형식', 대상: `${String(mem.nameMasked)} (${c === 'irb' ? 'IRB' : '연구심의'})`, 시트: COMMITTEE_SHEETS.roster, 행: '임기', 내용: `"${t}" / 임기 형식 아님`, 조치: '원문 유지, 확인 필요' });
        return t;
      });
      mem.terms = terms;
    }
  }
  for (const [k, v] of dateStat) {
    sheetCounts.push({ 파일: '-', 시트: `(날짜 정리) ${k}`, 데이터행: v.fixed + v.kept + v.status + v.split + v.bad, 처리: '표준 형식 YYYY.MM.DD. / 기간 / 연월', 결과: `정리 ${v.fixed} / 이미 표준 ${v.kept} / 상태값 ${v.status} / 날짜·메모 분리 ${v.split} / 해석 불가 ${v.bad}` });
  }
  console.log('날짜 정리:', [...dateStat].map(([k, v]) => `${k} 정리${v.fixed}·표준${v.kept}·상태${v.status}·분리${v.split}·불가${v.bad}`).join(' / '));

  // 적용 규정 판별 ↔ 엑셀 표기 비교
  const meetingDates = committee.research.meetings.map((m) => m.date);
  const summary: Record<string, unknown>[] = [];
  for (const [id, d] of projects) {
    const input: ProjectInput = {
      id, type: d.type as ProjectType, reviewName: d.reviewName as string | undefined,
      startDate: toISODate(d.startDate as string) ?? null, endDate: toISODate(d.endDate as string) ?? null,
      review: { no: getPath(d, 'review.no') as string | undefined, ym: getPath(d, 'review.ym') as string | undefined },
    };
    const reg = determineRegime(input, meetingDates);
    const ex = excelRegime.get(id)?.value ?? null;
    if (reg.status === 'pre') checks.push({ 구분: '규정 시행 전 과제', 대상: id, 시트: '-', 행: '', 내용: reg.basis, 조치: '기한 산정·진행 현황 집계 제외' });
    if (reg.status === 'unknown') checks.push({ 구분: '적용 규정 판별 불가', 대상: id, 시트: '-', 행: '', 내용: reg.basis, 조치: '연구기간 확인 필요' });
    const cmp = compareExcelRegime(reg.regime, ex);
    // 판별 결과 사용 (2026.11.13. 승인), 엑셀 표기는 legacyNote 기록
    if (cmp && reg.regime) note(id, `엑셀 규정 표기 "${ex}" / 판별 결과 ${REGIMES[reg.regime].label} 사용 (${cmp.level === 'warn' ? '판단 기준 상이' : '기한 산정 동일, 표기만 상이'})`);
    if (cmp) checks.push({ 구분: cmp.level === 'warn' ? '규정 판별 상이' : '규정 표기만 상이', 대상: id, 시트: '평가 및 공표', 행: '', 내용: `${cmp.text} / 판별: ${reg.regime ? REGIMES[reg.regime].label : '-'} (${reg.basis})`, 조치: cmp.level === 'warn' ? '확인 필요 표시' : '조치 없음' });
    // 평균 점수 비교
    const evs = (getPath(d, 'evaluation.evaluators') as { score: number | null }[] | undefined) ?? [];
    const scores = evs.map((e) => e.score).filter((s): s is number => typeof s === 'number');
    const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
    const exAvg = d._excelAverage;
    if (avg !== null && typeof exAvg === 'number' && Math.abs(avg - exAvg) > 0.1) {
      mismatches.push({ 관리번호: id, 항목: '평가 평균점수', 원장시트: '앱 재산정', 원장값: String(avg), 비교시트: '점수 및 의견반영여부', 비교값: String(exAvg), 처리: '앱 산정값 사용, legacyNote 기록' });
      note(id, `평균점수 엑셀 ${exAvg} / 재산정 ${avg} 상이`);
    }
    delete d._excelAverage;
    delete d._excelRegime;
    if (ex) d.excelRegimeLabel = ex;
    d.legacyNote = (legacyNotes.get(id) ?? []).join('\n');
    if (reviewFlags.has(id)) d.reviewFlags = reviewFlags.get(id);
    if (remarks.has(id)) d.remarks = remarks.get(id);
    summary.push({
      관리번호: id, 유형: d.type, 연구과제명: d.title, 연구기간: d.periodFinal ?? d.periodInitial ?? '', 연구종료일: d.endDate ?? '',
      심의승인번호: getPath(d, 'review.no') ?? '', 판별규정: regimeResultLabel(reg),
      판별근거: reg.basis, 엑셀규정표기: ex ?? '', legacyNote건수: legacyNotes.get(id)?.length ?? 0,
    });
  }

  const cmtSummary = (['research', 'irb'] as const).flatMap((c) => [
    { 위원회: c === 'research' ? '연구심의위원회' : '기관생명윤리위원회', 구분: '위원(익명화)', 건수: committee[c].members.size },
    { 위원회: c === 'research' ? '연구심의위원회' : '기관생명윤리위원회', 구분: '회의', 건수: committee[c].meetings.length },
    { 위원회: c === 'research' ? '연구심의위원회' : '기관생명윤리위원회', 구분: '심의 상세', 건수: committee[c].reviews.length },
  ]);

  // 메모·안내 문구 안의 날짜도 표준 형식으로 ("2025-08-08" → "2025.08.08.", 2026.12.11.)
  const stdText = (v: unknown) => (typeof v === 'string' ? v.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => formatDate(m)) : v);
  for (const d of projects.values()) {
    if (d.legacyNote) d.legacyNote = stdText(d.legacyNote);
    for (const f of (d.reviewFlags as { message: string }[] | undefined) ?? []) f.message = stdText(f.message) as string;
  }
  for (const rows of [checks, mismatches] as Record<string, unknown>[][]) for (const r of rows) for (const k of Object.keys(r)) r[k] = stdText(r[k]);
  for (const r of summary) for (const k of Object.keys(r)) r[k] = stdText(r[k]);

  writeFileSync(join(out, '01_시트별_건수.csv'), csv(sheetCounts));
  writeFileSync(join(out, '02_불일치_목록.csv'), csv(mismatches, ['관리번호', '항목', '원장시트', '원장값', '비교시트', '비교값', '처리']));
  writeFileSync(join(out, '03_확인필요_목록.csv'), csv(checks, ['구분', '대상', '시트', '행', '내용', '조치']));
  writeFileSync(join(out, '04_과제_요약.csv'), csv(summary));
  writeFileSync(join(out, '05_심의위원회_요약.csv'), csv(cmtSummary));
  writeFileSync(join(out, 'migration-preview.json'), JSON.stringify({
    generatedAt: new Date().toISOString(), baseDate: formatDate(TODAY), draft: true,
    projects: Object.fromEntries(projects),
    committees: Object.fromEntries((['research', 'irb'] as const).map((c) => [c, {
      members: [...committee[c].members.values()], meetings: committee[c].meetings.sort((a, b) => a.date.localeCompare(b.date)), reviews: committee[c].reviews,
    }])),
  }, null, 2));

  const byType = (t: string) => [...projects.values()].filter((d) => d.type === t).length;
  // 규정 구간별 × 유형별 건수
  const byRegime = new Map<string, Record<string, number>>();
  for (const r of summary) {
    const k = String(r.판별규정);
    const row = byRegime.get(k) ?? { A: 0, B: 0, C: 0 };
    row[String(r.유형)]++;
    byRegime.set(k, row);
  }
  const regimeRows = [...byRegime].map(([k, v]) => ({ 적용규정: k, 내부: v.A, 위탁: v.B, 수탁: v.C, 계: v.A + v.B + v.C }));
  writeFileSync(join(out, '09_규정구간별_건수.csv'), csv(regimeRows));
  console.log(`과제 ${projects.size}건 (내부 ${byType('A')} / 위탁 ${byType('B')} / 수탁 ${byType('C')})`);
  console.log(`불일치 ${mismatches.length}건 (보충 ${mismatches.filter((m) => m.처리 === '빈 칸 보충').length}건) / 확인 필요 ${checks.length}건`);
  console.log(`위원회: ${cmtSummary.map((c) => `${c.위원회} ${c.구분} ${c.건수}`).join(' / ')}`);
  regimeRows.forEach((r) => console.log(`  ${r.적용규정}: ${r.계}건 (내부 ${r.내부} / 위탁 ${r.위탁} / 수탁 ${r.수탁})`));
  console.log(`결과: ${out}`);
}

void main();
