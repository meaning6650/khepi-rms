/**
 * 입력 규칙 (지시서 8장) — 날짜·기간·출생년월·금액·심의승인번호 정규화와 표시
 * 저장·표시·내보내기 형식 통일 (2026.12.11.): 날짜 "YYYY.MM.DD." / 기간 "YYYY.MM.DD.~YYYY.MM.DD." / 연월 "YYYY.MM."
 *   연월 기간 "YYYY.MM.~YYYY.MM." (위원 임기 등, 끝 없는 현 임기 "YYYY.MM.~")
 *   공문번호 "부서명-번호(YYYY.MM.DD.)" / 금액 number / 심의승인번호 "YYMM-NN" 문자열
 * 기한 계산 등 내부 연산만 ISO "YYYY-MM-DD" 사용 (toISODate 로 변환, 저장하지 않음)
 */

/* ---------- 날짜 기본 연산 (UTC 기준, 시간대 영향 없음) ---------- */

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function isValidYMD(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function toISO(y: number, m: number, d: number): string {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

function splitISO(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m, d];
}

/** b - a (일) */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = splitISO(a);
  const [by, bm, bd] = splitISO(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = splitISO(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** 월 더하기, 말일 보정 (엑셀 EDATE 방식): 2025-08-31 +1 → 2025-09-30 */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = splitISO(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** 오늘 날짜 (사용자 PC 기준) */
export function todayISO(now = new Date()): string {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/* ---------- 단일 날짜 ---------- */

/** 두 자리 연도 → 네 자리 (00~69 → 20xx, 70~99 → 19xx) */
function expandYear(yy: number): number {
  return yy < 70 ? 2000 + yy : 1900 + yy;
}

/**
 * 날짜 입력 정규화
 * 허용: 20211210 / 2021.12.10 / 2021.12.10. / 21.12.10 / 2021-12-10 / 2021/12/10 / 2021. 12. 10.
 * 반환: ISO 또는 null(해석 불가·존재하지 않는 날짜)
 */
export function parseDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim().replace(/\.$/, '');
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (!m) m = /^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/.exec(s);
  let y: number, mo: number, d: number;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    const short = /^(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/.exec(s);
    if (!short) return null;
    [y, mo, d] = [expandYear(Number(short[1])), Number(short[2]), Number(short[3])];
  }
  return isValidYMD(y, mo, d) ? toISO(y, mo, d) : null;
}

/** 저장값("YYYY.MM.DD.")·ISO 어느 쪽이든 내부 연산용 ISO 로 (해석 불가면 null) */
export function toISODate(v: string | null | undefined): string | null {
  return typeof v === 'string' ? parseDate(v) : null;
}

/** 과제 입력의 연구시작일·종료일(저장 형식 "YYYY.MM.DD.")을 내부 연산용 ISO 로 바꾼 사본 */
export function withIsoDates<T extends { startDate?: string | null; endDate?: string | null }>(p: T): T {
  return { ...p, startDate: toISODate(p.startDate) ?? null, endDate: toISODate(p.endDate) ?? null };
}

/** 화면 표시·저장 "YYYY.MM.DD." (ISO·표준 형식 모두 입력 가능) */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) { const p = parseDate(iso); if (!p) return iso; iso = p; }
  const [y, m, d] = splitISO(iso);
  return `${pad(y, 4)}.${pad(m)}.${pad(d)}.`;
}

/** 일시 표시 "2026.12.11. 14:24" (사용자 PC 시간대) */
export function formatDateTime(d: Date | string): string {
  const t = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(t.getTime())) return String(d);
  return `${formatDate(toISO(t.getFullYear(), t.getMonth() + 1, t.getDate()))} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

/** 시행일 등 짧은 표기 "2025.8.11." */
export function formatDateShort(iso: string): string {
  const [y, m, d] = splitISO(iso);
  return `${y}.${m}.${d}.`;
}

/* ---------- 기간 ---------- */

export type Period = { start: string; end: string };

/** 기간 문자열 → [시작, 종료] 두 조각 (끝 날짜 연도 생략 시 앞 날짜 연도로 보완) */
function splitPeriod(input: string): [string, string] | null {
  const s = input.trim();
  let parts: string[] | null = null;
  const compact = /^(\d{8})\s*[-~–]?\s*(\d{8})$/.exec(s); // 20250407-20251106 또는 2025040720251106
  if (compact) parts = [compact[1], compact[2]];
  else if (/[~～–]/.test(s)) parts = s.split(/\s*[~～–]\s*/);
  else {
    // 구분자 "-" 만 쓴 경우: "2025.1.1-2025.12.31" / "2025.4.7-4.11" (ISO 형식 날짜와 혼용 불가)
    const dash = /^(\d{4}\s*[.\/]\s*\d{1,2}\s*[.\/]\s*\d{1,2}\.?)\s*-\s*((?:\d{4}\s*[.\/]\s*)?\d{1,2}\s*[.\/]\s*\d{1,2}\.?)$/.exec(s);
    if (dash) parts = [dash[1], dash[2]];
  }
  if (!parts || parts.length !== 2) return null;
  let [a, b] = parts.map((x) => x.trim());
  // 끝 날짜 연도 생략: "2025. 4. 7. ~ 4.11." → 2025.4.11.
  const ya = /^(\d{4})\s*[.\-/]/.exec(a) ?? /^(\d{4})\d{4}$/.exec(a);
  if (ya && /^\d{1,2}\s*[.\-/]\s*\d{1,2}\.?$/.test(b)) b = `${ya[1]}.${b}`;
  return [a, b];
}

/**
 * 기간 입력 정규화
 * 허용: 20250101-20251231 / 2025040720251106 / 2025.1.1~2025.12.31 / 2025.01.01.~2025.12.31. / 2025-01-01~2025-12-31
 *       2025. 4. 7. ~ 4.11. / 2025.4.7~4.11 (끝 날짜 연도 생략 → 앞 날짜 연도)
 */
export function parsePeriod(input: string | null | undefined): Period | null {
  if (!input) return null;
  const parts = splitPeriod(input);
  if (!parts) return null;
  const start = parseDate(parts[0]);
  const end = parseDate(parts[1]);
  if (!start || !end || end < start) return null;
  return { start, end };
}

/** "2025.01.01.~2025.12.31." */
export function formatPeriod(p: Period | null): string {
  return p ? `${formatDate(p.start)}~${formatDate(p.end)}` : '';
}

/* ---------- 출생년월 (YYMMDD) ---------- */

/** 650506 → 1965-05-06. 두 자리 연도는 기준일 연도 이하면 20xx, 초과면 19xx */
export function parseBirth(input: string | null | undefined, refISO = todayISO()): string | null {
  if (!input) return null;
  refISO = toISODate(refISO) ?? refISO; // 기준일은 "YYYY.MM.DD."·ISO 모두 허용
  const s = input.replace(/\D/g, '');
  if (s.length === 8) { const iso = parseDate(s); return iso && iso <= refISO ? iso : null; } // 19650506 / 1965.05.06.
  if (s.length !== 6) return null;
  const yy = Number(s.slice(0, 2));
  const refYY = Number(refISO.slice(2, 4));
  const y = yy <= refYY ? 2000 + yy : 1900 + yy;
  const mo = Number(s.slice(2, 4));
  const d = Number(s.slice(4, 6));
  return isValidYMD(y, mo, d) ? toISO(y, mo, d) : null;
}

/** 만 나이 (기준일 표기는 화면에서) */
export function ageOn(birthISO: string, refISO: string): number {
  const [by, bm, bd] = splitISO(toISODate(birthISO) ?? birthISO);
  const [ry, rm, rd] = splitISO(toISODate(refISO) ?? refISO);
  return ry - by - (rm < bm || (rm === bm && rd < bd) ? 1 : 0);
}

/** 마스킹 "65****" (쉼표 표시 금지) */
export function maskBirth(input: string): string {
  const s = input.replace(/\D/g, '');
  return s.length >= 2 ? `${s.slice(0, 2)}****` : '';
}

/* ---------- 금액 ---------- */

/** 숫자만 저장. "48,000,000원" → 48000000 / 숫자 없으면 null */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : null;
  const s = input.replace(/[^\d]/g, '');
  return s ? Number(s) : null;
}

/** 화면에만 천 단위 쉼표 */
export function formatMoney(n: number | null | undefined): string {
  return n === null || n === undefined ? '' : n.toLocaleString('ko-KR');
}

/* ---------- 심의승인번호 "YYMM-NN" ---------- */

const REVIEW_NO = /^(\d{2})(\d{2})-(\d{1,3})$/;

/**
 * 심의승인번호 정규화 (엑셀에서 날짜로 바뀐 값 복원 포함)
 * "2103-10" 그대로 / "2103-10-01"·Date(2103-10-01) → "2103-10" / "1906-01-01" → "1906-01"
 */
export function normalizeReviewNo(input: string | Date | null | undefined): string | null {
  if (!input) return null;
  if (input instanceof Date) {
    return `${pad(input.getUTCFullYear(), 4)}-${pad(input.getUTCMonth() + 1)}`;
  }
  const s = input.trim();
  if (REVIEW_NO.test(s)) return s;
  const asDate = /^(\d{4})-(\d{2})-01(?:T.*)?$/.exec(s);
  if (asDate) return `${asDate[1]}-${asDate[2]}`;
  return null;
}

/** 심의승인번호 앞 4자리(YYMM) → 심의 연월 "2021.03." */
export function reviewYmFromNo(no: string | null | undefined): string | null {
  const m = no ? REVIEW_NO.exec(no.trim()) : null;
  if (!m) return null;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return `${2000 + Number(m[1])}.${m[2]}.`;
}

/** 심의 연월 "2021.03." / "2021.3" / "202103" → { y, m } */
export function parseYm(input: string | null | undefined): { y: number; m: number } | null {
  if (!input) return null;
  const s = input.trim().replace(/\.$/, '');
  const m = /^(\d{4})\s*[.\-/]?\s*(\d{1,2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 ? { y, m: mo } : null;
}

/* ---------- 입력값에서 날짜 추출 (공문번호 등) ---------- */

export type ExtractedDate = { iso: string; fromDoc: boolean };

/**
 * 입력 문자열에서 날짜 추출
 * - 날짜만 입력 → fromDoc false
 * - "건강증진연구소-1204(2025.12.03.)" 처럼 공문번호 안 날짜 → fromDoc true
 */
export function extractDate(input: string | null | undefined): ExtractedDate | null {
  if (!input) return null;
  const s = input.trim();
  const whole = parseDate(s);
  if (whole) return { iso: whole, fromDoc: false };
  const re = /(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})|(?<!\d)((?:19|20)\d{2})(\d{2})(\d{2})(?!\d)/g;
  for (const m of s.matchAll(re)) {
    const [y, mo, d] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
    if (isValidYMD(Number(y), Number(mo), Number(d))) {
      return { iso: toISO(Number(y), Number(mo), Number(d)), fromDoc: true };
    }
  }
  return null;
}

/* ---------- O / X / 해당없음 ---------- */

export const OX_VALUES = ['O', 'X', '해당없음'] as const;

/** 미이행으로 보는 입력값 */
const NOT_DONE = new Set(['x', '진행중', '진행 중', '미실시', '미제출', '-']);
export function isNotDone(v: string | null | undefined): boolean {
  return !v || !v.trim() || NOT_DONE.has(v.trim().toLowerCase());
}
export function isNotApplicable(v: string | null | undefined): boolean {
  return !!v && v.replace(/\s/g, '') === '해당없음';
}

/* ---------- 빈 칸 안내 문구 ---------- */

export const PLACEHOLDER = {
  doc: '(작성 필요) 예: 건강증진연구소-1450(2026.10.10.)',
  date: '(작성 필요) 예: 20251010',
  period: '(작성 필요) 예: 20250101-20251231',
  money: '(작성 필요) 예: 50000000',
  text: '(작성 필요)',
} as const;

/* ---------- 입력칸 자동 정리 (입력칸에서 벗어날 때, 2026.12.10.) ---------- */

/** date 날짜 / period 기간 / ym 연월 / doc 공문번호 / dateOrPeriod 회의 개최일(기간형 서면회의) / birth 출생년월
 *  term 임기 (날짜 기간 또는 연월 기간, 끝 없는 현 임기 허용) */
export type EntryKind = 'date' | 'period' | 'ym' | 'doc' | 'dateOrPeriod' | 'birth' | 'term';

/* ---------- 연월 기간 (표준 형식 5번째, 2026.12.11.) ---------- */

/**
 * 연월 기간 정리 → "YYYY.MM.~YYYY.MM." / 끝 없음 "YYYY.MM.~"
 * 허용: 2020. 1 ~ 4. / 2022 . 1.~ 6. / 2025.1.~2026.12. / 202501-202612 / 2021(연도만 → 2021.01.~2021.12.) / 2026. 1. ~
 * 해석 불가·없는 월·시작 > 끝 → null
 */
export function parseYmPeriod(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.replace(/\s+/g, '').replace(/[～–]/g, '~');
  const ym = (y: string, m: string) => (+m >= 1 && +m <= 12 ? `${y}.${m.padStart(2, '0')}.` : null);
  let m = /^(\d{4})\.?$/.exec(s);
  if (m) return `${m[1]}.01.~${m[1]}.12.`;
  m = /^(\d{4})\.(\d{1,2})\.?~$/.exec(s);
  if (m) { const a = ym(m[1], m[2]); return a ? `${a}~` : null; }
  m = /^(\d{4})\.?(\d{1,2})\.?[~-](?:(\d{4})\.?)?(\d{1,2})\.?$/.exec(s) ?? /^(\d{4})(\d{2})[~-](\d{4})(\d{2})$/.exec(s);
  if (!m) return null;
  const a = ym(m[1], m[2]);
  const b = ym(m[3] ?? m[1], m[4]);
  if (!a || !b || b < a) return null;
  return `${a}~${b}`;
}

export type EntryResult =
  | { status: 'empty'; value: '' }
  | { status: 'ok'; value: string; changed: boolean }
  | { status: 'invalid'; value: string; message: string };

/** 연월 표시 "2026.12." */
export function formatYm(ym: { y: number; m: number }): string {
  return `${ym.y}.${String(ym.m).padStart(2, '0')}.`;
}

const DATE_LIKE = /^(\d{8}|\d{2,4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?)$/;

function dateIssue(part: string): string {
  return DATE_LIKE.test(part.trim()) ? '없는 날짜 / 확인 필요' : '날짜 형식 아님 / 예: 20251010';
}

/**
 * 입력값 정리: 단일 날짜 → "2025.04.07." / 기간 → "2025.04.07.~2025.11.06." / 연월 → "2026.12."
 * 없는 날짜·시작일 > 종료일·형식 오류는 변환하지 않고 원문 유지 + 경고 문구
 */
export function normalizeEntry(kind: EntryKind, raw: string | null | undefined): EntryResult {
  const input = (raw ?? '').trim();
  if (!input) return { status: 'empty', value: '' };

  if (kind === 'birth') {
    const iso = parseBirth(input);
    if (!iso) return { status: 'invalid', value: input, message: /^\d{6}$|^\d{8}$/.test(input.replace(/\D/g, '')) ? '없는 날짜 / 확인 필요' : '출생년월 형식 아님 / 예: 650506' };
    const value = formatDate(iso);
    return { status: 'ok', value, changed: value !== input };
  }

  if (kind === 'term') {
    // 날짜 기간이면 날짜 기간, 끝 없는 날짜("2025.4.1.~")는 "2025.04.01.~", 그 밖은 연월 기간
    if (splitPeriod(input)) {
      const r = normalizeEntry('period', input);
      if (r.status === 'ok') return r;
    }
    const open = /^(.+?)\s*[~～]\s*$/.exec(input);
    const od = open ? parseDate(open[1]) : null;
    if (od) { const value = `${formatDate(od)}~`; return { status: 'ok', value, changed: value !== input }; }
    const v = parseYmPeriod(input);
    if (v) return { status: 'ok', value: v, changed: v !== input };
    return { status: 'invalid', value: input, message: '임기 형식 아님 / 예: 20250101-20261231 또는 2025.01.~2026.12.' };
  }

  if (kind === 'dateOrPeriod') {
    // 단일 날짜로 읽히면 날짜, 아니면 기간 (서면회의 "2025. 1. 13 ~ 1. 17.")
    if (parseDate(input) || !splitPeriod(input)) return normalizeEntry('date', input);
    return normalizeEntry('period', input);
  }

  if (kind === 'date') {
    const iso = parseDate(input);
    if (!iso) return { status: 'invalid', value: input, message: dateIssue(input) };
    const value = formatDate(iso);
    return { status: 'ok', value, changed: value !== input };
  }

  if (kind === 'doc') {
    const r = normalizeDocNo(input);
    if (r.status === 'ok') return { status: 'ok', value: r.value, changed: r.value !== input };
    if (r.status === 'empty') return { status: 'empty', value: '' };
    return { status: 'invalid', value: input, message: r.message };
  }

  if (kind === 'ym') {
    const ym = parseYm(input);
    if (!ym) {
      const looks = /^\d{4}\s*[.\-/]?\s*\d{1,2}\.?$/.test(input);
      return { status: 'invalid', value: input, message: looks ? '없는 월 / 확인 필요' : '연월 형식 아님 / 예: 202612' };
    }
    const value = formatYm(ym);
    return { status: 'ok', value, changed: value !== input };
  }

  // 기간
  const p = parsePeriod(input);
  if (p) {
    const value = formatPeriod(p);
    return { status: 'ok', value, changed: value !== input };
  }
  const parts = splitPeriod(input) ?? input.split(/\s*[~～–]\s*/);
  if (parts.length === 2) {
    const [a, b] = parts.map((x) => parseDate(x));
    if (a && b && b < a) return { status: 'invalid', value: input, message: '시작일이 종료일보다 늦음 / 확인 필요' };
    if (!a || !b) return { status: 'invalid', value: input, message: `${dateIssue(!a ? parts[0] : parts[1])} (${!a ? '시작일' : '종료일'})` };
  }
  return { status: 'invalid', value: input, message: '기간 형식 아님 / 예: 20250101-20251231' };
}

/* ---------- 심의 정보 검증 ---------- */

/** 심의승인번호 앞 4자리(YYMM)와 심의 개최연월 비교 — 다르면 경고 문구 */
export function checkReviewNoVsYm(no: string | null | undefined, ym: string | null | undefined): string | null {
  const fromNo = reviewYmFromNo(no);
  const parsed = parseYm(ym);
  if (!fromNo || !parsed) return null;
  return fromNo === formatYm(parsed) ? null : '심의승인번호와 개최연월 불일치 / 확인 필요';
}

/** 심의승인번호 화면 표시: "X" 원문은 "심의 미실시" (2026.12.10. 결정, 저장값은 원문 유지) */
export function reviewNoDisplay(no: string | null | undefined): string {
  const t = (no ?? '').trim();
  return /^x$/i.test(t) ? '심의 미실시' : t;
}

/* ---------- 공문번호·기록물번호 (2026.12.10.) ---------- */

/** 표준 형식: 부서명-번호(YYYY.MM.DD.)  예) 건강증진연구소-1450(2026.10.10.) */
export const DOC_NO_EXAMPLE = '건강증진연구소-1450(2026.10.10.)';

/** 공문번호 칸에 그대로 두는 상태값 (O·X·해당없음 등) */
const DOC_STATUS_VALUES = new Set(['o', 'x', '○', '해당없음', '해당 없음', '-', '진행중', '진행 중', '미실시', '미제출', '메모보고']); // 메모보고: 정상 상태값 (2026.12.11. 결정)

export type DocNoResult =
  | { status: 'ok'; value: string; kind: 'doc' | 'date' | 'status' | 'multi' }
  | { status: 'invalid'; value: string; message: string };

function normalizeOneDoc(raw: string): DocNoResult {
  const t = raw.trim().replace(/\s*호$/, '');
  if (t === '×') return { status: 'ok', value: 'X', kind: 'status' }; // 엑셀 "×" → X
  if (DOC_STATUS_VALUES.has(t.toLowerCase())) return { status: 'ok', value: t, kind: 'status' };
  const onlyDate = parseDate(t);
  if (onlyDate) return { status: 'ok', value: formatDate(onlyDate), kind: 'date' };
  // 부서명-번호 + 시행일(괄호·공백 구분, 끝 "호" 허용)
  const m = /^(.*?\S)\s*-\s*(\d+)\s*(?:호)?\s*(.*)$/.exec(t);
  if (!m || !/[가-힣A-Za-z]/.test(m[1])) {
    return { status: 'invalid', value: raw, message: `공문번호 형식 아님 / 예: ${DOC_NO_EXAMPLE}` };
  }
  const dept = m[1].replace(/\s+/g, ' ').trim();
  const rest = m[3].replace(/^\(\s*|\s*\)\s*(?:호)?$/g, '').replace(/\s*호$/, '').trim();
  if (!rest) return { status: 'invalid', value: raw, message: '(시행일 필요)' };
  const iso = parseDate(rest);
  if (!iso) {
    const looks = /^(\d{8}|\d{2,4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?)$/.test(rest);
    return { status: 'invalid', value: raw, message: looks ? '없는 날짜 / 확인 필요 (시행일)' : `공문번호 형식 아님 / 예: ${DOC_NO_EXAMPLE}` };
  }
  return { status: 'ok', value: `${dept}-${m[2]}(${formatDate(iso)})`, kind: 'doc' };
}

/**
 * 공문번호 정리 → 표준 형식
 * - "건강증진연구소-1450 20261010" / "…-1450(2026.10.10)" / "…-1450 2026.10.10." → "건강증진연구소-1450(2026.10.10.)"
 * - 끝의 "호" 제거 (엑셀 "연구통계팀-66(2022.02.24.)호")
 * - 시행일 없음 → "(시행일 필요)" 경고, 값 그대로
 * - 날짜만·O/X/해당없음 입력은 그대로 허용 (날짜는 날짜 규칙으로 정리)
 * - 여러 건(쉼표·줄바꿈 구분)은 각각 정리 후 ", " 로 연결
 */
export function normalizeDocNo(raw: string | null | undefined): DocNoResult | { status: 'empty'; value: '' } {
  const input = (raw ?? '').trim();
  if (!input) return { status: 'empty', value: '' };
  // 쉼표·줄바꿈 또는 공백 뒤 "부서명-번호" 로 시작하는 다음 공문 기준으로 나눔
  const parts = input.split(/\s*[,\n]\s*|\s+(?=[가-힣A-Za-z&·]+\s*-\s*\d)/).filter(Boolean);
  if (parts.length > 1) {
    const rs = parts.map(normalizeOneDoc);
    const bad = rs.find((r) => r.status === 'invalid');
    if (bad && bad.status === 'invalid') return { status: 'invalid', value: input, message: bad.message };
    return { status: 'ok', value: rs.map((r) => r.value).join(', '), kind: 'multi' };
  }
  return normalizeOneDoc(input);
}

/**
 * 공문번호 + 메모 혼합 값 분리 (이관용, 2026.12.11. 결정)
 * "금연정책팀-1336(2024.12.20.) 메모보고" → { doc: "금연정책팀-1336(2024.12.20.)", remark: "메모보고" }
 * 표준 공문번호가 하나도 없으면 null
 */
export function splitDocAndRemark(raw: string): { doc: string; remark: string } | null {
  const docs: string[] = [];
  const rest: string[] = [];
  // 공백으로 나뉜 공문번호 조각(부서명-번호 + 시행일)을 다시 묶어 판단
  const joined = raw.trim().replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')');
  const re = /([가-힣A-Za-z&·]+\s*-\s*\d+\s*호?\s*(?:\(\s*[^)]*\)|\s\d{8}|\s\d{2,4}[.\-/]\d{1,2}[.\-/]\d{1,2}\.?)\s*호?)/g;
  let last = 0;
  for (const m of joined.matchAll(re)) {
    const r = normalizeDocNo(m[1]);
    if (r.status === 'ok' && (r.kind === 'doc' || r.kind === 'multi')) {
      docs.push(r.value);
      rest.push(joined.slice(last, m.index));
      last = (m.index ?? 0) + m[0].length;
    }
  }
  rest.push(joined.slice(last));
  if (!docs.length) return null;
  return { doc: docs.join(', '), remark: rest.join(' ').replace(/\s+/g, ' ').trim() };
}
