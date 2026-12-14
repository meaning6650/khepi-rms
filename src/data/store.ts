/**
 * Firestore 데이터 연결 (5단계, 2026.12.14.)
 * - 과제·위원회 목록은 onSnapshot 실시간 구독 (다른 사용자 수정·확인 필요 해제 즉시 반영)
 * - 저장: 항목 단위 즉시 저장 + 수정 이력(history) 같은 일괄 쓰기(batch)로 기록
 * - 날짜는 저장 형식 "YYYY.MM.DD." 그대로 (지시서 4장)
 */
import { useEffect, useMemo, useState } from 'react';
import {
  collection, doc, onSnapshot, orderBy, query, writeBatch, type DocumentData,
} from 'firebase/firestore';
import { firebase } from './firebase';
import { formatDateTime } from '../domain/fields';
import type { ChangeRecord } from '../domain/changes';
import type { ProjectInput, ReviewFlag } from '../domain/types';

export type ProjectType = 'A' | 'B' | 'C';
export const TYPE_LABEL: Record<ProjectType, string> = { A: '내부연구', B: '위탁연구', C: '수탁연구' };
export const TYPE_SHORT: Record<ProjectType, string> = { A: '내부', B: '위탁', C: '수탁' };

/** projects/{관리번호} 문서 (이관 JSON 과 같은 구조, 지시서 4장) */
export type ProjectDoc = ProjectInput & {
  id: string;
  type: ProjectType;
  title?: string;
  year?: number;
  seq?: number;
  dept?: string;
  org?: string;
  pi?: string;
  periodInitial?: string;
  periodFinal?: string;
  budget?: number | string;
  legacyNote?: string;
  excelRegimeLabel?: string;
  changes?: ChangeRecord[];
  changeStatus?: '있음' | '해당없음' | '미입력';
  updatedAt?: string;
  updatedBy?: string;
  [k: string]: unknown;
};

export type HistoryEntry = { id: string; field: string; path?: string; before: string; after: string; by: string; byName?: string; at: string; ts: string };

const email = () => (firebase().auth.currentUser?.email ?? '').trim().toLowerCase();
const userName = () => firebase().auth.currentUser?.displayName || email();

/** 점 경로 값 읽기 ("review.no") */
export function getPath(o: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), o);
}

/** 이력 표시용 문자열 */
export function show(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

type Snap<T> = { data: T; loading: boolean; error: string };

function useCollection<T>(path: string[] | null, map: (id: string, d: DocumentData) => T, order?: string): Snap<T[]> {
  const key = path?.join('/') ?? '';
  const [state, setState] = useState<Snap<T[]>>({ data: [], loading: true, error: '' });
  useEffect(() => {
    if (!path) return undefined;
    const db = firebase().db;
    const ref = collection(db, path[0], ...path.slice(1));
    const q = order ? query(ref, orderBy(order, 'desc')) : ref;
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => map(d.id, d.data())), loading: false, error: '' }),
      (e) => setState((s) => ({ ...s, loading: false, error: errorText(e) })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, order]);
  return state;
}

/** 과제 정렬: 유형(A·B·C) → 연도 내림차순 → 연번 내림차순 */
function byId(a: ProjectDoc, b: ProjectDoc) {
  if (a.type !== b.type) return a.type.localeCompare(b.type);
  const ya = Number(a.year ?? a.id.split('-')[1]); const yb = Number(b.year ?? b.id.split('-')[1]);
  if (ya !== yb) return yb - ya;
  return Number(b.seq ?? b.id.split('-')[2]) - Number(a.seq ?? a.id.split('-')[2]);
}

export function useProjects(): Snap<ProjectDoc[]> {
  const s = useCollection(['projects'], (id, d) => ({ ...(d as ProjectDoc), id }));
  const sorted = useMemo(() => [...s.data].sort(byId), [s.data]);
  return { ...s, data: sorted };
}

export function useHistory(projectId: string | null): Snap<HistoryEntry[]> {
  return useCollection(projectId ? ['projects', projectId, 'history'] : null, (id, d) => ({ ...(d as HistoryEntry), id }), 'ts');
}

/* ---------- 저장 ---------- */

export type FieldUpdate = { path: string; value: unknown; label: string; before?: unknown; after?: string };

/** 저장 실패 문구 */
export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return '권한 없음 / 편집 권한 또는 관리자 확인 필요';
  if (code === 'unavailable') return '네트워크 연결 확인 필요';
  return (e as Error)?.message || '알 수 없는 오류';
}

/**
 * 과제 항목 저장 + 수정 이력 기록 (한 번에)
 * - flags: 저장 후 남길 확인 필요 목록 (항목을 고치면 해당 확인 필요 해제)
 */
export async function saveProject(p: ProjectDoc, updates: FieldUpdate[], flags?: ReviewFlag[]): Promise<void> {
  const db = firebase().db;
  const by = email();
  const now = new Date();
  const ts = now.toISOString();
  const at = formatDateTime(now);
  const batch = writeBatch(db);
  const data: Record<string, unknown> = { updatedAt: ts, updatedBy: by };
  for (const u of updates) data[u.path] = u.value;
  if (flags) data.reviewFlags = flags;
  batch.update(doc(db, 'projects', p.id), data);
  updates.forEach((u, i) => {
    batch.set(doc(collection(db, 'projects', p.id, 'history')), {
      field: u.label, path: u.path, before: show(u.before ?? getPath(p, u.path)), after: u.after ?? show(u.value),
      by, byName: userName(), at, ts: `${ts}#${String(i).padStart(2, '0')}`,
    });
  });
  const removed = (p.reviewFlags ?? []).filter((f) => flags && !flags.some((g) => g.field === f.field && g.message === f.message));
  removed.forEach((f, i) => {
    batch.set(doc(collection(db, 'projects', p.id, 'history')), {
      field: '확인 필요 해제', path: 'reviewFlags', before: `${f.field} / ${f.message}`, after: '해제',
      by, byName: userName(), at, ts: `${ts}#9${i}`,
    });
  });
  await batch.commit();
}

/** 항목 경로를 고치면 해당 확인 필요 해제: 같은 항목 또는 상위·하위 경로 */
export function flagsAfter(p: ProjectDoc, paths: string[]): ReviewFlag[] | undefined {
  const cur = p.reviewFlags ?? [];
  const hit = (f: ReviewFlag) => paths.some((x) => f.field === x || x.startsWith(`${f.field}.`) || f.field.startsWith(`${x}.`));
  return cur.some(hit) ? cur.filter((f) => !hit(f)) : undefined;
}

/* ---------- 심의위원회 ---------- */

export type Cmt = 'research' | 'irb';
export type MemberDoc = { id: string; nameMasked?: string; org?: string; role?: string; terms?: string[]; note?: string[] | string; [k: string]: unknown };
export type MeetingDoc = {
  id: string; date?: string; dateText?: string; year?: number; mode?: string; enrolled?: number | null; attended?: number | null;
  agendaCount?: number | null; agendaTitles?: string; resultText?: string; docNo?: string; place?: string; [k: string]: unknown;
};
export type ReviewDoc = {
  id: string; year?: number; month?: number; meeting?: string; meetingDate?: string; kind?: string; projectTitle?: string;
  pi?: string; result?: string; reviewNo?: string; projectId?: string | null; note?: string; reviewerMasked?: string; [k: string]: unknown;
};

export function useCommittee(c: Cmt) {
  const members = useCollection(['committees', c, 'members'], (id, d) => ({ ...(d as MemberDoc), id }));
  const meetings = useCollection(['committees', c, 'meetings'], (id, d) => ({ ...(d as MeetingDoc), id }));
  const reviews = useCollection(['committees', c, 'reviews'], (id, d) => ({ ...(d as ReviewDoc), id }));
  return {
    members: useMemo(() => [...members.data].sort((a, b) => a.id.localeCompare(b.id)), [members.data]),
    meetings: useMemo(() => [...meetings.data].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))), [meetings.data]),
    reviews: useMemo(() => [...reviews.data].sort((a, b) => String(b.meetingDate ?? b.year ?? '').localeCompare(String(a.meetingDate ?? a.year ?? ''))), [reviews.data]),
    loading: members.loading || meetings.loading || reviews.loading,
    error: members.error || meetings.error || reviews.error,
  };
}

/** 연구심의위원회 회의 개최일 (심의 승인일 산출용, 적용 규정 판별) */
export function useResearchMeetingDates(): string[] {
  const m = useCollection(['committees', 'research', 'meetings'], (_id, d) => String(d.date ?? ''));
  return useMemo(() => m.data.filter(Boolean), [m.data]);
}

/** 위원회 문서 저장(추가·수정) + 위원회 수정 이력 */
export async function saveCommitteeDoc(c: Cmt, sub: 'members' | 'meetings' | 'reviews', id: string | null, data: Record<string, unknown>, label: string, before: string, after: string): Promise<string> {
  const db = firebase().db;
  const by = email();
  const now = new Date();
  const batch = writeBatch(db);
  const ref = id ? doc(db, 'committees', c, sub, id) : doc(collection(db, 'committees', c, sub));
  batch.set(ref, { ...data, updatedAt: now.toISOString(), updatedBy: by }, { merge: true });
  batch.set(doc(collection(db, 'committees', c, 'history')), {
    field: label, path: `${sub}/${ref.id}`, before, after, by, byName: userName(), at: formatDateTime(now), ts: now.toISOString(),
  });
  await batch.commit();
  return ref.id;
}

export async function deleteCommitteeDoc(c: Cmt, sub: 'members' | 'meetings' | 'reviews', id: string, label: string, before: string): Promise<void> {
  const db = firebase().db;
  const by = email();
  const now = new Date();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'committees', c, sub, id));
  batch.set(doc(collection(db, 'committees', c, 'history')), {
    field: label, path: `${sub}/${id}`, before, after: '삭제', by, byName: userName(), at: formatDateTime(now), ts: now.toISOString(),
  });
  await batch.commit();
}

export function useCommitteeHistory(c: Cmt): Snap<HistoryEntry[]> {
  return useCollection(['committees', c, 'history'], (id, d) => ({ ...(d as HistoryEntry), id }), 'ts');
}
