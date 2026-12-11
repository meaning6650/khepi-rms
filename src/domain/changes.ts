/**
 * 연구과제 변경 기록 (projects/{id}.changes, 2026.12.11. 승인)
 * 제22조 기준: 변경 항목 체크 시 구분(심의/통보) 자동 지정
 *   심의 (서식 제8·9호): 타 과제로의 변경, 연구비 증액, 연구책임자 변경, 비목 간 변경 30% 이상
 *   통보 (서식 제10호): 참여연구원 변경, 연구기간 변경, 연구비 예산내역 변경(30% 미만), 과제명·내용 경미한 변경
 * 날짜는 저장 형식 "YYYY.MM.DD.", 공문번호는 "부서명-번호(YYYY.MM.DD.)"
 */
import { formatPeriod, parsePeriod } from './fields';

export type ChangeKind = '심의' | '통보';

export const CHANGE_ITEMS = [
  { key: 'otherProject', label: '타 과제로의 변경', kind: '심의' },
  { key: 'budgetIncrease', label: '연구비 증액', kind: '심의' },
  { key: 'pi', label: '연구책임자 변경', kind: '심의' },
  { key: 'budgetItem30', label: '비목 간 변경 30% 이상', kind: '심의' },
  { key: 'researchers', label: '참여연구원 변경', kind: '통보' },
  { key: 'period', label: '연구기간 변경', kind: '통보' },
  { key: 'budgetDetail', label: '연구비 예산내역 변경(30% 미만)', kind: '통보' },
  { key: 'minor', label: '과제명·내용 경미한 변경', kind: '통보' },
] as const satisfies readonly { key: string; label: string; kind: ChangeKind }[];

export type ChangeItemKey = (typeof CHANGE_ITEMS)[number]['key'];

export const CHANGE_FORMS: Record<ChangeKind, string> = { 심의: '서식 제8·9호', 통보: '서식 제10호' };
export const REVIEW_RESULTS = ['승인', '조건부 승인', '보완 후 재심의', '반려'] as const;

export type ChangeRecord = {
  seq: number;                 // 회차 (1부터)
  kind: ChangeKind | '';       // 구분 — 항목 체크 시 자동, 판단 불가면 '' (확인 필요)
  items: ChangeItemKey[];      // 변경 항목
  before: string;              // 변경 전 (연구기간 변경이면 연구기간, 연구책임자 변경이면 성명)
  after: string;               // 변경 후
  date: string;                // 통보일 (통보) / 심의 결과 통지일 등 (YYYY.MM.DD.)
  note: string;                // 비고
  noticeDocNo: string;         // 통보 공문번호 (통보)
  requestDocNo: string;        // 신청 공문번호 (심의)
  reviewResult: string;        // 심의 결과 (심의)
  reviewNo: string;            // 심의승인번호 YYMM-NN (심의)
  resultDocNo: string;         // 결과 통지 공문번호 (심의)
  by: string;                  // 작성자 이메일 (소문자)
  at: string;                  // 작성 일시
};

export function emptyChange(seq: number): ChangeRecord {
  return {
    seq, kind: '', items: [], before: '', after: '', date: '', note: '',
    noticeDocNo: '', requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '', by: '', at: '',
  };
}

/** 체크한 항목으로 구분 지정: 심의 항목이 하나라도 있으면 심의, 통보 항목만 있으면 통보, 없으면 '' */
export function kindOf(items: readonly string[]): ChangeKind | '' {
  const kinds = CHANGE_ITEMS.filter((i) => items.includes(i.key)).map((i) => i.kind);
  if (kinds.includes('심의')) return '심의';
  if (kinds.includes('통보')) return '통보';
  return '';
}

export const itemLabel = (k: string) => CHANGE_ITEMS.find((i) => i.key === k)?.label ?? k;

/** 공문번호 미입력: 통보 = 통보 공문번호 / 심의 = 신청·결과 통지 공문번호 중 하나라도 비면 */
export function missingDoc(c: ChangeRecord): boolean {
  if (c.kind === '통보') return !c.noticeDocNo.trim();
  if (c.kind === '심의') return !c.requestDocNo.trim() || !c.resultDocNo.trim();
  return !c.noticeDocNo.trim() && !c.requestDocNo.trim() && !c.resultDocNo.trim();
}

export type ChangeSummary = { total: number; review: number; notice: number; unknown: number; missingDoc: number };

export function summarizeChanges(changes: readonly ChangeRecord[] = []): ChangeSummary {
  return {
    total: changes.length,
    review: changes.filter((c) => c.kind === '심의').length,
    notice: changes.filter((c) => c.kind === '통보').length,
    unknown: changes.filter((c) => !c.kind).length,
    missingDoc: changes.filter(missingDoc).length,
  };
}

/**
 * 변경 기록 상태 (projects.changeStatus, 2026.12.11. 결정)
 * 있음: 변경 기록 1건 이상 / 해당없음: 변경 없음 확인 (엑셀 "해당없음") / 미입력: 확인 전 (엑셀 빈 칸)
 */
export type ChangeStatus = '있음' | '해당없음' | '미입력';

export function changeStatusOf(changes: readonly ChangeRecord[] = [], stored?: string): ChangeStatus {
  if (changes.length) return '있음';
  return stored === '해당없음' ? '해당없음' : '미입력';
}

/** 화면·엑셀 표시: "3건 (심의 1 / 통보 2)" / "해당없음(변경 없음 확인)" / "미입력" */
export function changeStatusLabel(changes: readonly ChangeRecord[] = [], stored?: string): string {
  const st = changeStatusOf(changes, stored);
  if (st === '있음') {
    const s = summarizeChanges(changes);
    return `${s.total}건 (심의 ${s.review} / 통보 ${s.notice}${s.unknown ? ` / 미지정 ${s.unknown}` : ''})`;
  }
  return st === '해당없음' ? '해당없음(변경 없음 확인)' : '미입력';
}

/** 수정 이력 기록용 한 줄 요약 */
export function changeSummaryText(c: ChangeRecord | undefined): string {
  if (!c) return '';
  const docs = c.kind === '심의'
    ? [c.requestDocNo && `신청 ${c.requestDocNo}`, c.reviewResult && `${c.reviewResult}${c.reviewNo ? ` ${c.reviewNo}` : ''}`, c.resultDocNo && `결과 ${c.resultDocNo}`]
    : [c.date && `통보일 ${c.date}`, c.noticeDocNo && `통보 ${c.noticeDocNo}`];
  return [c.kind || '미지정', c.items.length ? c.items.map(itemLabel).join('·') : '항목 미기재',
    (c.before || c.after) && `${c.before || '-'} → ${c.after || '-'}`, ...docs, c.note && `비고 ${c.note}`].filter(Boolean).join(' / ');
}

/** 이관 회차 확인 필요 해제 조건: 모든 회차에 변경 항목·구분이 있음 */
export const changesComplete = (changes: readonly ChangeRecord[]) => changes.every((c) => c.items.length > 0 && !!c.kind);

/** 서식 표시 (시안 08) */
export const CHANGE_FORM_TEXT: Record<ChangeKind, string> = { 심의: '서식 제8호 신청서 / 제9호 통지서', 통보: '서식 제10호 변경내역서' };

/** 변경 기록 저장 시 과제 본문에 반영할 값 */
export type ChangeEffect = { periodFinal?: string; pi?: string };

/**
 * 반영 규칙
 * - 연구기간 변경: 변경 후 값이 기간으로 해석되면 연구기간(최종) 갱신 → 시작·종료일·기한 재계산
 * - 연구책임자 변경: 심의 결과 승인·조건부 승인일 때만 연구책임자 갱신
 * 변경 전·후 칸은 하나라서, 연구기간 변경을 함께 체크하면 연구기간 값으로 사용
 */
export function changeEffect(c: ChangeRecord): ChangeEffect {
  const e: ChangeEffect = {};
  if (c.items.includes('period')) {
    const p = parsePeriod(c.after);
    if (p) e.periodFinal = formatPeriod(p);
  } else if (c.items.includes('pi') && c.kind === '심의' && (c.reviewResult === '승인' || c.reviewResult === '조건부 승인') && c.after.trim()) {
    e.pi = c.after.trim();
  }
  return e;
}

/** 변경 전 자동 입력값: 연구기간 변경 체크 → 현재 연구기간 / 연구책임자 변경 → 현재 연구책임자 */
export function autoBefore(items: readonly string[], current: { period: string; pi: string }): string | null {
  if (items.includes('period')) return current.period;
  if (items.includes('pi')) return current.pi;
  return null;
}
