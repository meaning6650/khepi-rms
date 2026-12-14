/**
 * 견본 데이터 (가상 과제·인물) — 에뮬레이터·테스트 전용 (2026.12.14.)
 * 실제 사이트는 Firestore 운영 데이터만 사용, 이 파일은 앱 번들에 들어가지 않음
 * 구조는 이관 JSON(projects / committees)과 같음, 날짜는 저장 형식 "YYYY.MM.DD."
 */

const blankChange = { before: '', after: '', date: '', note: '', noticeDocNo: '', requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '', by: 'sample', at: '2026.12.14.' };

export const SAMPLE_PROJECTS: Record<string, Record<string, unknown>> = {
  'B-2025-3': {
    type: 'B', year: 2025, seq: 3, title: '지역사회 통합건강증진사업 성과지표 개선 방안 연구', reviewName: '심의O',
    dept: '건강증진연구소', org: '가나대학교 산학협력단', pi: '김하늘',
    periodInitial: '2025.04.07.~2025.10.31.', periodFinal: '2025.04.07.~2025.11.06.', startDate: '2025.04.07.', endDate: '2025.11.06.',
    budget: 48000000,
    review: { no: '2503-04', ym: '2025.03.', result: '조건부 승인' },
    contract: { method: '수의계약', notice: 'O', noticeDocNo: '건강증진연구소-498(2025.04.25.)' },
    reports: { kickoff: '건강증진연구소-512(2025.04.30.)', final: '건강증진연구소-1302(2025.11.04.)' },
    evaluation: {
      evalDate: '2025.10.28.', submittedAt: '2025.12.03.', resultDoc: '건강증진연구소-1204(2025.12.03.)',
      evaluators: [{ name: '평가위원1', score: 82 }, { name: '평가위원2', score: 79 }, { name: '평가위원3', score: 83 }],
    },
    finalReport: { status: 'O', delayRequested: 'X', docNo: '건강증진연구소-188(2026.02.20.)', submittedAt: '2026.02.20.' },
    publication: { openness: '공개', homepageRegisteredAt: '2026.04.28.', docs: { finalReport: 'O', resultEval: 'O', infoSummary: 'O', nonPublicSummary: '해당없음' } },
    changeStatus: '있음',
    changes: [
      { ...blankChange, seq: 1, kind: '통보', items: ['researchers'], before: '공동연구원 3명', after: '공동연구원 4명', date: '2025.06.04.', noticeDocNo: '건강증진연구소-330(2025.06.04.)' },
      { ...blankChange, seq: 2, kind: '통보', items: ['period'], before: '2025.04.07.~2025.10.31.', after: '2025.04.07.~2025.11.06.', date: '2025.09.09.', noticeDocNo: '건강증진연구소-755(2025.09.09.)' },
      { ...blankChange, seq: 3, kind: '심의', items: ['budgetItem30'], note: '인건비 → 연구활동비', requestDocNo: '건강증진연구소-906(2025.10.15.)', reviewResult: '승인', reviewNo: '2510-03' },
    ],
  },
  'A-2026-2': {
    type: 'A', year: 2026, seq: 2, title: '청소년 신체활동 실태 기초조사', reviewName: '심의O',
    dept: '건강증진정책실', org: '한국건강증진개발원', pi: '이바다',
    periodInitial: '2026.03.02.~2026.12.31.', periodFinal: '2026.03.02.~2026.12.31.', startDate: '2026.03.02.', endDate: '2026.12.31.',
    budget: 15000000, excelRegimeLabel: '2022년도 규정',
    review: { no: '2602-01', ym: '2026.02.', result: '승인' },
    reports: { kickoff: '특수', final: '건강증진연구소-1500(2026.12.20.)' },
    publication: { homepageRegisteredAt: '아직 안함' },
    reviewFlags: [
      { field: 'reports.kickoff', message: '"특수" / 공문번호 형식 아님 / 예: 건강증진연구소-1450(2026.10.10.)' },
      { field: 'publication.homepageRegisteredAt', message: '원장 "아직 안함" / 평가 및 공표 "2025.08.08." 상이, 확인 필요' },
      { field: 'changes', message: '변경 기록 1회차 변경 항목 미기재 / 앱에서 항목 선택 시 구분 자동 지정' },
    ],
    remarks: { 'reports.final': '메모보고' },
    legacyNote: 'reports.kickoff: 원장 빈 칸 → 견본 값 보충\n엑셀 규정 표기 "2022년도 규정" / 판별 결과 현행 사용',
    changeStatus: '있음',
    changes: [{ ...blankChange, seq: 1, kind: '통보', items: [], date: '2026.10.01.', note: '이관: 엑셀 연구과제변경/통보 "통보"', noticeDocNo: '건강증진연구소-1225(2026.10.01.)', by: 'migration' }],
  },
  'B-2026-1': {
    type: 'B', year: 2026, seq: 1, title: '건강도시 평가체계 고도화를 위한 연구', reviewName: '심의O',
    dept: '지역건강증진실', org: '다라연구소', pi: '박소나무',
    periodInitial: '2026.05.01.~2026.10.20.', periodFinal: '2026.05.01.~2026.10.20.', startDate: '2026.05.01.', endDate: '2026.10.20.',
    budget: 60000000, review: { no: '2604-02', ym: '2026.04.', result: '승인' },
    reports: { kickoff: '다라연구소 공문 연구지원2026-0512' }, externalDocs: ['reports.kickoff'],
    changeStatus: '미입력', changes: [],
  },
  'A-2026-1': {
    type: 'A', year: 2026, seq: 1, title: '국민건강증진종합계획 중점과제 모니터링 지표 분석', reviewName: '심의O',
    dept: '건강증진연구소', org: '한국건강증진개발원', pi: '최여름',
    periodInitial: '2026.02.02.~2026.11.30.', periodFinal: '2026.02.02.~2026.11.30.', startDate: '2026.02.02.', endDate: '2026.11.30.',
    budget: 20000000, review: { no: '2601-03', ym: '2026.01.', result: '승인' },
    changeStatus: '해당없음', changes: [],
  },
  'C-2026-1': {
    type: 'C', year: 2026, seq: 1, title: '금연지원서비스 효과성 분석 (수탁)', reviewName: '심의X',
    dept: '금연사업실', org: '한국건강증진개발원', pi: '정가을',
    periodFinal: '2026.01.15.~2026.12.15.', startDate: '2026.01.15.', endDate: '2026.12.15.',
    trust: { orderer: '보건복지부', amount: 90000000 }, changeStatus: '미입력', changes: [],
  },
  'B-2022-5': {
    type: 'B', year: 2022, seq: 5, title: '비만 예방 환경 조성 정책 개발', reviewName: '심의O',
    dept: '건강증진정책실', org: '마바대학교', pi: '한겨울',
    periodFinal: '2022.12.01.~2023.10.31.', startDate: '2022.12.01.', endDate: '2023.10.31.',
    budget: 35000000, review: { no: '2211-02', ym: '2022.11.', result: '승인' },
    changeStatus: '해당없음', changes: [],
  },
  'B-2018-9': {
    type: 'B', year: 2018, seq: 9, title: '건강생활실천 지역사회 연계 모형 개발 (견본)', reviewName: '심의O',
    dept: '건강증진연구소', org: '아자대학교 산학협력단', pi: '송가람',
    periodFinal: '2018.05.14.~2018.11.30.', startDate: '2018.05.14.', endDate: '2018.11.30.', budget: 30000000,
    changeStatus: '미입력', changes: [],
  },
  'A-2021-2': {
    type: 'A', year: 2021, seq: 2, title: '건강생활실천 인식도 조사', reviewName: '심의O',
    dept: '건강증진연구소', org: '한국건강증진개발원', pi: '윤봄',
    periodFinal: '2021.05.25.~2021.10.31.', startDate: '2021.05.25.', endDate: '2021.10.31.',
    budget: 8000000, review: { no: '2103-10', ym: '2021.03.', result: '승인' },
    changeStatus: '해당없음', changes: [],
  },
};

export const SAMPLE_COMMITTEES = {
  research: {
    members: [
      { nameMasked: '강○람', role: '위원장', org: '한국건강증진개발원', terms: ['2025.04.01.~2027.03.31.'], note: [] },
      { nameMasked: '서○온', role: '위원', org: '사아대학교', terms: ['2024.11.01.~2026.10.31.', '2026.11.01.~2027.01.31.'], note: [] },
      { nameMasked: '문○진', role: '위원', org: '자차연구원', terms: ['2025.01.~2025.12.', '2026.01.~'], note: [] },
      { nameMasked: '임○윤', role: '위원', org: '카타대학교', terms: ['2025.08.11.~2027.08.10.'], note: ['외부위원'] },
    ],
    meetings: [
      { id: '2026-09-15', date: '2026.09.15.', dateText: '2026.09.15.~2026.09.19.', mode: '서면', enrolled: 5, attended: 5, agendaCount: 2, agendaTitles: '건강도시 평가체계 고도화 과제 변경 외 1건', resultText: '승인 1 / 조건부승인 1', docNo: '건강증진연구소-1450(2026.09.15.)' },
      { id: '2026-04-10', date: '2026.04.10.', dateText: '2026.04.10.', mode: '대면', enrolled: 5, attended: 4, agendaCount: 3, agendaTitles: '건강도시 평가체계 고도화 외 2건', resultText: '승인 2 / 보완후재심의 1', docNo: '건강증진연구소-602(2026.04.10.)' },
      { id: '2026-02-12', date: '2026.02.12.', dateText: '2026.02.12.', mode: '대면', enrolled: 5, attended: 5, agendaCount: 2, agendaTitles: '청소년 신체활동 실태 기초조사 외 1건', resultText: '승인 2', docNo: '건강증진연구소-210(2026.02.12.)' },
    ],
    reviews: [
      { year: 2026, month: 4, projectTitle: '건강도시 평가체계 고도화를 위한 연구', result: '승인', reviewNo: '2604-02', projectId: 'B-2026-1', note: '' },
      { year: 2026, month: 2, projectTitle: '청소년 신체활동 실태 기초조사', result: '승인', reviewNo: '2602-01', projectId: 'A-2026-2', note: '' },
    ],
  },
  irb: {
    members: [
      { nameMasked: '백○연', role: '위원장', org: '파하대학교', terms: ['2025.01.01.~2026.12.31.'], note: [] },
      { nameMasked: '남○나', role: '위원', org: '한국건강증진개발원', terms: ['2025.01.01.~2026.12.31.'], note: [] },
    ],
    meetings: [
      { id: '2026-08-20', date: '2026.08.20.', dateText: '2026.08.20.', mode: '대면', enrolled: 3, attended: 3, agendaCount: 1, agendaTitles: '청소년 신체활동 실태 기초조사', resultText: '승인 1', docNo: '건강증진연구소-1310(2026.08.20.)' },
    ],
    reviews: [
      { year: 2026, meeting: '8월(8.20)', meetingDate: '2026.08.20.', kind: '신규', projectTitle: '청소년 신체활동 실태 기초조사', pi: '이바다', reviewerMasked: '백○연', result: '승인' },
    ],
  },
};
