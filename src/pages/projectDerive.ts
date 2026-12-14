/** 과제 문서 → 적용 규정·단계·기한 계산 (목록·상세·진행현황·첫 화면 공통) */
import { formatDate, parsePeriod, todayISO, type Period } from '../domain/fields';
import { computeStages, summarize, type ProgressSummary, type StageResult } from '../domain/stages';
import { determineRegime, type RegimeResult } from '../domain/regimes';
import type { ProjectInput } from '../domain/types';
import type { ProjectDoc } from '../data/store';

export type Derived = {
  input: ProjectInput;
  period: Period | null;
  reg: RegimeResult;
  stages: StageResult[];
  sum: ProgressSummary;
  /** 머리 카드 주요 기한 ("최종보고서 2026.02.06.") */
  dues: string[];
};

/** 연구기간(최종 우선, 없으면 최초)으로 연구시작일·종료일 보정 */
export function toInput(p: ProjectDoc): ProjectInput {
  const period = parsePeriod(p.periodFinal) ?? parsePeriod(p.periodInitial);
  return {
    ...p,
    startDate: period ? formatDate(period.start) : (p.startDate ?? null),
    endDate: period ? formatDate(period.end) : (p.endDate ?? null),
  };
}

export function derive(p: ProjectDoc, meetingDates: string[], today = todayISO()): Derived {
  const input = toInput(p);
  const period = parsePeriod(p.periodFinal) ?? parsePeriod(p.periodInitial);
  const reg = determineRegime(input, meetingDates);
  const stages = computeStages(input, reg.regime, today);
  const sum = summarize(stages, input.endDate, today);
  const dues = stages
    .filter((st) => ['finalReport', 'publication', 'checklist'].includes(st.key) && st.due)
    .map((st) => `${st.key === 'publication' ? '결과 공표' : st.key === 'checklist' ? '점검표' : st.name.replace(' 제출', '')} ${st.dueLabel}`);
  return { input, period, reg, stages, sum, dues };
}

/** 연구기간 저장 시 같이 갱신할 연구시작일·종료일 */
export function periodDates(p: ProjectDoc, path: 'periodInitial' | 'periodFinal', value: string) {
  const next = { ...p, [path]: value };
  const period = parsePeriod(next.periodFinal) ?? parsePeriod(next.periodInitial);
  if (!period) return [];
  const start = formatDate(period.start);
  const end = formatDate(period.end);
  return [
    ...(start !== p.startDate ? [{ path: 'startDate', value: start, label: '연구시작일(자동)' }] : []),
    ...(end !== p.endDate ? [{ path: 'endDate', value: end, label: '연구종료일(자동)' }] : []),
  ];
}
