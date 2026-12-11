/** 1단계 정적 화면용 더미 데이터 (실제 과제·인물 아님) */
import type { ReviewFlag } from '../domain/types';
import type { ChangeRecord } from '../domain/changes';
import type { RegimeKey } from '../domain/regimes';

export type ProjectType = 'A' | 'B' | 'C';
export const TYPE_LABEL: Record<ProjectType, string> = { A: '내부연구', B: '위탁연구', C: '수탁연구' };
export const TYPE_SHORT: Record<ProjectType, string> = { A: '내부', B: '위탁', C: '수탁' };

export type DummyProject = {
  id: string;
  type: ProjectType;
  title: string;
  reviewName: string;
  dept: string;
  org: string;
  pi: string;
  period: string;
  endDate: string;
  budget: number;
  regime: RegimeKey | null;
  /** 'pre' = 규정 시행 전 과제 (2019.4.18. 이전 시작, 기한 미적용) */
  regimeStatus?: 'pre';
  regimeBasis: string;
  excelRegime?: string;
  reviewNo?: string;
  reviewYm?: string;
  reviewResult?: string;
  nextStep?: string;
  nextDue?: string;
  nextStatus?: string;
  nextTone?: 'over' | 'late' | 'neutral' | 'done';
  /** 확인 필요 표시 (이관 시 해석 불가·상이 값) */
  reviewFlags?: ReviewFlag[];
  /** 항목별 비고 { 항목 경로: 비고 } */
  remarks?: Record<string, string>;
  /** 외부 기관 문서로 인정한 공문번호 칸 (형식 검사 제외) */
  externalDocs?: string[];
  /** 연구과제 변경 기록 (회차별) */
  changes?: ChangeRecord[];
  /** 변경 기록 상태 (변경 기록 없을 때 해당없음 / 미입력 구분) */
  changeStatus?: '있음' | '해당없음' | '미입력';
  /** 견본 공문번호 값 { 항목 경로: 값 } */
  docValues?: Record<string, string>;
};

export const PROJECTS: DummyProject[] = [
  {
    id: 'B-2025-3', type: 'B', title: '지역사회 통합건강증진사업 성과지표 개선 방안 연구', reviewName: '심의O',
    dept: '건강증진연구소', org: '가나대학교 산학협력단', pi: '김하늘', period: '2025.04.07.~2025.11.06.', endDate: '2025.11.06.',
    budget: 48000000, regime: 'R2025', regimeBasis: '연구종료일 2025.11.06. / 2025.8.11. 이후 종료 과제 해당',
    reviewNo: '2503-04', reviewYm: '2025.03.', reviewResult: '조건부 승인',
    nextStep: '연구 추진과정 점검', nextDue: '2026.06.30.', nextStatus: '기한 경과 92일', nextTone: 'over',
    changes: [
      { seq: 1, kind: '통보', items: ['researchers'], before: '공동연구원 3명', after: '공동연구원 4명', date: '2025.06.04.', note: '',
        noticeDocNo: '건강증진연구소-330(2025.06.04.)', requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '', by: 'kim@khepi.or.kr', at: '2025.06.04. 10:20' },
      { seq: 2, kind: '통보', items: ['period'], before: '2025.04.07.~2025.10.31.', after: '2025.04.07.~2025.11.06.', date: '2025.09.09.', note: '',
        noticeDocNo: '건강증진연구소-755(2025.09.09.)', requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '', by: 'kim@khepi.or.kr', at: '2025.09.09. 14:05' },
      { seq: 3, kind: '심의', items: ['budgetItem30'], before: '', after: '', date: '', note: '인건비 → 연구활동비',
        noticeDocNo: '', requestDocNo: '건강증진연구소-906(2025.10.15.)', reviewResult: '승인', reviewNo: '2510-03', resultDocNo: '', by: 'kim@khepi.or.kr', at: '2025.10.15. 09:40' },
    ],
  },
  {
    id: 'A-2026-2', type: 'A', title: '청소년 신체활동 실태 기초조사', reviewName: '심의O',
    dept: '건강증진정책실', org: '한국건강증진개발원', pi: '이바다', period: '2026.03.02.~2026.12.31.', endDate: '2026.12.31.',
    budget: 15000000, regime: 'R2025', regimeBasis: '연구종료일 2026.12.31. / 2025.8.11. 이후 종료 과제 해당',
    excelRegime: '2022년도 규정', reviewNo: '2602-01', reviewYm: '2026.02.', reviewResult: '승인',
    nextStep: '연구과제 평가', nextDue: '2026.12.31.', nextStatus: 'D-92', nextTone: 'neutral',
    reviewFlags: [
      { field: 'reports.kickoff', message: '"특수" / 공문번호 형식 아님 / 예: 건강증진연구소-1450(2026.10.10.)' },
      { field: 'publication.homepageRegisteredAt', message: '원장 "아직 안함" / 평가 및 공표 "2025.08.08." 상이, 확인 필요' },
      { field: 'changes', message: '변경 기록 1회차 변경 항목 미기재 / 앱에서 항목 선택 시 구분 자동 지정' },
    ],
    remarks: { 'reports.final': '메모보고' },
    changeStatus: '있음',
    changes: [
      { seq: 1, kind: '통보', items: [], before: '', after: '', date: '2026.10.01.', note: '이관: 엑셀 연구과제변경/통보 "통보"',
        noticeDocNo: '건강증진연구소-1225(2026.10.01.)', requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '', by: 'migration', at: '2026.12.11.' },
    ],
  },
  {
    id: 'B-2026-1', type: 'B', title: '건강도시 평가체계 고도화를 위한 연구', reviewName: '심의O',
    dept: '지역건강증진실', org: '다라연구소', pi: '박소나무', period: '2026.05.01.~2026.10.20.', endDate: '2026.10.20.',
    budget: 60000000, regime: 'R2025', regimeBasis: '연구종료일 2026.10.20. / 2025.8.11. 이후 종료 과제 해당',
    reviewNo: '2604-02', reviewYm: '2026.04.', reviewResult: '승인',
    nextStep: '종료보고', nextDue: '2026.10.20.', nextStatus: 'D-20', nextTone: 'late',
    externalDocs: ['reports.kickoff'], docValues: { 'reports.kickoff': '다라연구소 공문 연구지원2026-0512' },
  },
  {
    id: 'A-2026-1', type: 'A', title: '국민건강증진종합계획 중점과제 모니터링 지표 분석', reviewName: '심의O',
    dept: '건강증진연구소', org: '한국건강증진개발원', pi: '최여름', period: '2026.02.02.~2026.11.30.', endDate: '2026.11.30.',
    budget: 20000000, regime: 'R2025', regimeBasis: '연구종료일 2026.11.30. / 2025.8.11. 이후 종료 과제 해당',
    reviewNo: '2601-03', reviewYm: '2026.01.', reviewResult: '승인',
    nextStep: '연구과제 평가', nextDue: '2026.11.30.', nextStatus: 'D-61', nextTone: 'neutral',
    changeStatus: '해당없음',
  },
  {
    id: 'C-2026-1', type: 'C', title: '금연지원서비스 효과성 분석 (수탁)', reviewName: '심의X',
    dept: '금연사업실', org: '한국건강증진개발원', pi: '정가을', period: '2026.01.15.~2026.12.15.', endDate: '2026.12.15.',
    budget: 90000000, regime: null, regimeBasis: '수탁연구 / 발주처 계약조건 적용 (제27조)',
  },
  {
    id: 'B-2022-5', type: 'B', title: '비만 예방 환경 조성 정책 개발', reviewName: '심의O',
    dept: '건강증진정책실', org: '마바대학교', pi: '한겨울', period: '2022.12.01.~2023.10.31.', endDate: '2023.10.31.',
    budget: 35000000, regime: 'R2022', regimeBasis: '심의 승인 2022.11. / 2022.7.15. 이후 심의 승인 과제 해당',
    reviewNo: '2211-02', reviewYm: '2022.11.', reviewResult: '승인',
    nextStep: '-', nextStatus: '전 단계 완료', nextTone: 'done',
  },
  {
    id: '견본-B-2018', type: 'B', title: '건강생활실천 지역사회 연계 모형 개발 (견본)', reviewName: '심의O',
    dept: '건강증진연구소', org: '아자대학교 산학협력단', pi: '송가람', period: '2018.05.14.~2018.11.30.', endDate: '2018.11.30.',
    budget: 30000000, regime: null, regimeStatus: 'pre', regimeBasis: '연구시작일 2018.05.14. / 2019.4.18. 규정 제정 전 시작 과제 / 기한 미적용',
  },
  {
    id: 'A-2021-2', type: 'A', title: '건강생활실천 인식도 조사', reviewName: '심의O',
    dept: '건강증진연구소', org: '한국건강증진개발원', pi: '윤봄', period: '2021.05.25.~2021.10.31.', endDate: '2021.10.31.',
    budget: 8000000, regime: 'R2020', regimeBasis: '연구시작일 2021.05.25. / 2020.8.12. 이후 시작 과제 해당',
    reviewNo: '2103-10', reviewYm: '2021.03.', reviewResult: '승인',
    nextStep: '-', nextStatus: '전 단계 완료', nextTone: 'done',
  },
];

/* 진행 프로세스 탭 (B-2025-3, 오늘 2026.09.30. 기준) — 2단계에서 stages.ts 계산으로 대체 */
export type DummyStage = {
  no: number; name: string; kind: '필수' | '권고' | '해당 시'; article: string;
  content: string; forms: string; value: string; due: string;
  status: string; tone: 'done' | 'late' | 'over' | 'neutral' | 'review';
};

export const STAGES_B20253: DummyStage[] = [
  { no: 1, name: '연구과제 심의', kind: '필수', article: '제14·15조', content: '연구심의위원회 심의 결과', forms: '서식3·4호', value: '조건부 승인 (2503-04)', due: '-', status: '조건부 승인', tone: 'review' },
  { no: 2, name: '연구용역계약', kind: '해당 시', article: '제16조', content: '위탁연구 계약 체결·통보', forms: '-', value: 'O', due: '-', status: '완료', tone: 'done' },
  { no: 3, name: '착수보고', kind: '권고', article: '제21조', content: '목적·방법·일정 공유', forms: '서식7호', value: '건강증진연구소-512(2025.04.30.)', due: '-', status: '완료', tone: 'done' },
  { no: 4, name: '중간보고', kind: '권고', article: '제21조', content: '진행 상황·중간 성과 공유', forms: '서식7호', value: '', due: '-', status: '선택', tone: 'neutral' },
  { no: 5, name: '연구과제 평가', kind: '필수', article: '제23조', content: '종료 전 평가 / 3인 이상', forms: '서식11호', value: '2025.10.28.', due: '2025.11.06.', status: '기한 내 완료', tone: 'done' },
  { no: 6, name: '평가결과서 제출', kind: '필수', article: '제23조', content: '종료 후 1개월 이내 제출', forms: '서식11호', value: '건강증진연구소-1204(2025.12.03.)', due: '2025.12.06.', status: '기한 내 완료 (공문일 기준)', tone: 'done' },
  { no: 7, name: '종료보고', kind: '필수', article: '제24조', content: '연구종료일 이전 실시', forms: '서식7호', value: '건강증진연구소-1302(2025.11.04.)', due: '2025.11.06.', status: '기한 내 완료 (공문일 기준)', tone: 'done' },
  { no: 8, name: '최종보고서 제출', kind: '필수', article: '제25조', content: '종료 후 3개월 이내', forms: '별지1호, 서식12·18호', value: '2026.02.20.', due: '2026.02.06.', status: '지연 14일', tone: 'late' },
  { no: 9, name: '연구과제 결과 공표', kind: '필수', article: '제26조', content: '종료 후 6개월 이내 홈페이지 게시', forms: '서식12·13·14·15호', value: '2026.04.28.', due: '2026.05.06.', status: '기한 내 완료', tone: 'done' },
  { no: 10, name: '연구 추진과정 점검', kind: '필수', article: '제29조', content: '점검표 차년도 6월까지 통보', forms: '서식16호', value: '', due: '2026.06.30.', status: '기한 경과 92일', tone: 'over' },
];

export const HISTORY_B20253 = [
  { at: '2026.02.21. 10:12', by: '이바다', field: '최종보고서 제출일', before: '', after: '2026.02.20.' },
  { at: '2025.12.04. 15:40', by: '김하늘', field: '평가결과서 제출', before: 'X', after: '건강증진연구소-1204(2025.12.03.)' },
  { at: '2025.11.05. 09:02', by: '김하늘', field: '종료보고', before: '', after: '건강증진연구소-1302(2025.11.04.)' },
];

export const FILE_CATEGORIES = ['계획서', '심의', '계약', '착수보고', '중간보고', '평가', '종료보고', '최종보고서', '공표', '기타'] as const;

/** 근거 기록 견본 (원본 파일은 공유폴더 보관, 앱은 공문번호·파일명 기록) */
export const FILES_B20253 = [
  { category: '계획서', docNo: '건강증진연구소-301(2025.03.10.)', fileName: 'B-2025-3_계획서_20250310_연구계획서.hwp', by: '김하늘', at: '2025.03.10.' },
  { category: '심의', docNo: '건강증진연구소-355(2025.03.25.)', fileName: 'B-2025-3_심의_20250325_심의결과통지서.pdf', by: '김하늘', at: '2025.03.25.' },
  { category: '평가', docNo: '건강증진연구소-1204(2025.12.03.)', fileName: 'B-2025-3_평가_20251203_평가결과서.pdf', by: '김하늘', at: '2025.12.03.' },
  { category: '최종보고서', docNo: '건강증진연구소-188(2026.02.20.)', fileName: 'B-2025-3_최종보고서_20260220_최종보고서.pdf', by: '이바다', at: '2026.02.21.' },
];
