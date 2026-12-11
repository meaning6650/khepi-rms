/**
 * 판별·기한 산정에 쓰는 과제 데이터 (지시서 4장 projects 문서 중 해당 항목)
 * 날짜 저장 형식 "YYYY.MM.DD." (2026.12.11. 통일). 판별·기한 함수는 ISO·표준 형식 모두 받아 내부에서 ISO 로 변환
 */
import type { RegimeKey } from './regimes';
import type { ChangeRecord } from './changes';

export type ProjectType = 'A' | 'B' | 'C';

export type Evaluator = { name?: string; score?: number | null };

export type ProjectInput = {
  id?: string;
  type: ProjectType;
  reviewName?: string;            // "심의O" | "심의X"
  startDate?: string | null;
  endDate?: string | null;
  regimeOverride?: RegimeKey | null;
  review?: { no?: string; ym?: string; result?: string; date?: string | null };
  contract?: { notice?: string; noticeDocNo?: string }; // notice: O/X/해당없음, noticeDocNo: 계약공람 기록물번호
  reports?: { kickoff?: string; interim?: string; final?: string };
  evaluation?: {
    evalDate?: string;
    submittedAt?: string;
    resultDoc?: string;
    evaluators?: Evaluator[];
  };
  /** delayDocNo: 최종보고서 제출 지연(연기) 신청 기록물번호 (2026.12.11. 추가) */
  finalReport?: { status?: string; docNo?: string; submittedAt?: string; delayRequested?: string; delayDocNo?: string };
  publication?: { homepageRegisteredAt?: string };
  checklist?: string;
  /** 확인 필요 표시 (이관 시 해석 불가·상이 값). 확인 후 앱에서 해제 */
  reviewFlags?: ReviewFlag[];
  /** 항목별 비고 { 항목 경로: 비고 } — 칸에 섞여 있던 메모 분리분 등 */
  remarks?: Record<string, string>;
  /** 외부 기관 문서로 인정한 공문번호 칸 경로 — 형식 검사 제외, 화면 "외부 기관 문서" 표시 (2026.12.11.) */
  externalDocs?: string[];
  /** 연구과제 변경 기록 (회차별, 건수 제한 없음, 2026.12.11.) — domain/changes.ts */
  changes?: ChangeRecord[];
  /** 변경 기록 상태: 있음 / 해당없음(변경 없음 확인) / 미입력 — domain/changes.ts changeStatusOf */
  changeStatus?: '있음' | '해당없음' | '미입력';
};

export type ReviewFlag = { field: string; message: string };

/** 항목 경로 → 화면 이름 (확인 필요·비고 표시용) */
export const FIELD_LABELS: Record<string, string> = {
  'review.no': '심의승인번호', 'contract.notice': '계약공람', 'contract.noticeDocNo': '계약공람 기록물번호',
  'contract.method': '계약방식', 'reports.kickoff': '착수보고', 'reports.interim': '중간보고', 'reports.final': '종료보고',
  'change.basis': '변경 근거', changes: '변경 기록', 'evaluation.resultDoc': '연구과제 평가결과서', 'finalReport.status': '최종보고서',
  'finalReport.docNo': '최종보고서 제출 공문번호', 'finalReport.delayDocNo': '최종보고서 제출 지연 신청 기록물번호',
  'publication.homepageRegisteredAt': '홈페이지 등록일', checklist: '연구 추진과정 점검', alio: '알리오 공시',
  'alio.basis': '알리오 공시 근거', id: '관리번호',
};
export const fieldLabel = (f: string) => FIELD_LABELS[f] ?? f;

/* ---------- 근거 기록 (projects/{id}/files) ---------- */

export const EVIDENCE_CATEGORIES = [
  '계획서', '심의', '계약', '착수보고', '중간보고', '평가', '종료보고', '최종보고서', '공표', '기타',
] as const;
export type EvidenceCategory = (typeof EVIDENCE_CATEGORIES)[number];

/**
 * 근거 기록 — 파일 업로드 대신 공문번호·공유폴더 경로 기록 (Storage 보류, 2026.10.01. 결정)
 * Storage 도입 시 storagePath 사용 (현재 자리만 유지, 기존 기록 그대로 사용)
 */
export type EvidenceRecord = {
  category: EvidenceCategory;
  docNo: string;      // 공문번호 예: 건강증진연구소-1204(2025.12.03.)
  path: string;       // 과제 폴더 기준 상대 경로 (전체 경로 = config/settings.sharedRoot + 유형 폴더 + 관리번호 + path)
  fileName: string;   // 관리번호_분류_YYYYMMDD_원본명
  note: string;
  by: string;         // 작성자 이메일(소문자, 보안 규칙과 동일)
  at: string;         // 기록 일시 ISO
  storagePath?: string; // 자리만 유지, 현재 미사용 (Storage 도입 시 사용)
};
