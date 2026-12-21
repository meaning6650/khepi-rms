import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../app/auth';
import s from './Committee.module.css';
import { AutoField, Badge, Button, Field, Select, Table, TextArea, TextInput, ui, useToast, type BadgeTone } from '../components';
import { addDays, daysInMonth, formatDate, parseDate, parseMoney, parsePeriod, todayISO, toISO, type EntryKind } from '../domain/fields';
import {
  deleteCommitteeDoc, errorText, saveCommitteeDoc, show, useCommittee, useCommitteeHistory,
  type Cmt, type MeetingDoc, type MemberDoc, type ReviewDoc,
} from '../data/store';

type Sub = '위원 명단' | '회의 개최 현황' | '심의결과' | '수정 이력';
const CMT_LABEL: Record<Cmt, string> = { research: '연구심의위원회', irb: '기관생명윤리위원회' };
const resultTone = (r: string): BadgeTone => (r === '반려' ? 'over' : r.includes('재심의') || r.includes('보완') ? 'late' : r ? 'done' : 'neutral');

/** 임기 시작·끝 (날짜 기간·연월 기간·끝 없는 현 임기) */
export function termInfo(term: string | undefined): { start: string | null; end: string | null; open: boolean } {
  const t = (term ?? '').trim();
  if (!t) return { start: null, end: null, open: false };
  const p = parsePeriod(t);
  if (p) return { start: p.start, end: p.end, open: false };
  const ym = /^(\d{4})\.(\d{2})\.~(?:(\d{4})\.(\d{2})\.)?$/.exec(t);
  if (ym) {
    const start = toISO(+ym[1], +ym[2], 1);
    if (!ym[3]) return { start, end: null, open: true };
    return { start, end: toISO(+ym[3], +ym[4], daysInMonth(+ym[3], +ym[4])), open: false };
  }
  const od = /^(.+?)~$/.exec(t);
  const os = od ? parseDate(od[1]) : null;
  if (os) return { start: os, end: null, open: true };
  return { start: null, end: null, open: false };
}

const latestTerm = (m: MemberDoc) => {
  const terms = (m.terms ?? []).filter(Boolean);
  return [...terms].sort((a, b) => (termInfo(a).start ?? '').localeCompare(termInfo(b).start ?? '')).at(-1) ?? '';
};
const isInternal = (m: MemberDoc) => /한국건강증진개발원|개발원|KHEPI/i.test(String(m.org ?? ''));
const noteText = (m: MemberDoc) => (Array.isArray(m.note) ? m.note.join(' / ') : String(m.note ?? ''));

/** 첫 화면 요약용: 현 위원·임기 만료 예정 */
export function memberStats(members: MemberDoc[], today = todayISO()) {
  const soonLimit = addDays(today, 92);
  const info = members.map((m) => ({ m, t: termInfo(latestTerm(m)) }));
  const current = info.filter(({ t }) => t.open || (t.end !== null && t.end >= today));
  return {
    current: current.length,
    external: current.filter(({ m }) => !isInternal(m)).length,
    soon: current.filter(({ t }) => t.end !== null && t.end <= soonLimit).length,
    soonLimit,
  };
}

export function Committee() {
  const [cmt, setCmt] = useState<Cmt>('research');
  const [sub, setSub] = useState<Sub>('위원 명단');
  const [selMember, setSelMember] = useState<string | null>(null);
  const [selMeeting, setSelMeeting] = useState<string | null>(null);
  const { role } = useAuth();
  const canEdit = role === 'admin' || role === 'editor';
  const isAdmin = role === 'admin';
  const toast = useToast();
  const { members, meetings, reviews, loading, error } = useCommittee(cmt);
  const today = todayISO();
  const stat = useMemo(() => memberStats(members, today), [members, today]);

  const switchCmt = (c: Cmt) => { setCmt(c); setSelMember(null); setSelMeeting(null); };
  const member = members.find((m) => m.id === selMember) ?? null;
  const meeting = meetings.find((m) => m.id === selMeeting) ?? null;

  const addMember = async () => {
    try {
      const id = await saveCommitteeDoc(cmt, 'members', null, { nameMasked: '', role: '위원', org: '', terms: [], note: [] }, '위원 추가', '', '새 위원');
      setSelMember(id);
    } catch (e) { toast(`저장 실패 / 위원 추가 / ${errorText(e)}`); }
  };
  const addMeeting = async () => {
    try {
      const id = await saveCommitteeDoc(cmt, 'meetings', null, { date: '', dateText: '', mode: '', docNo: '' }, '회의 추가', '', '새 회의');
      setSelMeeting(id);
    } catch (e) { toast(`저장 실패 / 회의 추가 / ${errorText(e)}`); }
  };

  return (
    <div className={s.wrap}>
      <div className={s.top}>
        <h1 className={s.h1}>심의위원회 현황</h1>
        <div className={`${ui.segment} ${s.cmt}`} role="group">
          {(['research', 'irb'] as Cmt[]).map((c) => (
            <button key={c} aria-pressed={cmt === c} onClick={() => switchCmt(c)}>{CMT_LABEL[c]}</button>
          ))}
        </div>
      </div>

      {error && <div className={ui.notice} style={{ marginTop: 16 }}>불러오기 실패 / {error}</div>}

      <div className={s.cards}>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>현 위원</div><div className={s.sumNum}>{stat.current}</div><div className={s.sumSub}>임기 중 (전체 등록 {members.length}명)</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>외부위원</div><div className={s.sumNum}>{stat.external}</div><div className={s.sumSub}>소속 기준 / 내부 {stat.current - stat.external}</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>임기 만료 예정 (3개월 이내)</div><div className={s.sumNum} style={{ color: stat.soon ? 'var(--red-text)' : undefined }}>{stat.soon}</div><div className={s.sumSub}>기준일 {formatDate(today)}</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>최근 회의</div><div className={s.sumNum} style={{ fontSize: 18, paddingTop: 4 }}>{meetings[0]?.date || '-'}</div><div className={s.sumSub}>{meetings[0] ? `${meetings[0].mode || '-'} / 안건 ${meetings[0].agendaCount ?? '-'}건` : ''}</div></div>
      </div>

      <div className={s.bar}>
        <div className={ui.tabs} role="tablist" style={{ borderBottom: 0 }}>
          {(['위원 명단', '회의 개최 현황', '심의결과', '수정 이력'] as Sub[]).map((t) => (
            <button key={t} role="tab" aria-selected={sub === t} onClick={() => setSub(t)}>{t}</button>
          ))}
        </div>
        {canEdit && sub === '위원 명단' && <Button onClick={() => void addMember()}>위원 추가</Button>}
        {canEdit && sub === '회의 개최 현황' && <Button onClick={() => void addMeeting()}>회의 추가</Button>}
      </div>

      {loading && <div className={ui.notice}>불러오는 중</div>}

      {sub === '위원 명단' && (
        <>
          <div className={ui.notice} style={{ marginBottom: 12 }}>성명은 익명화만 저장 / 실명·생년월일은 정보보안 확인 전까지 저장 안 함</div>
          <div className={s.body}>
            <Table
              rows={members}
              rowKey={(m) => m.id}
              selectedKey={selMember}
              onRowClick={(m) => setSelMember(m.id)}
              columns={[
                { key: 'role', header: '구분', render: (m) => m.role || '-', width: 70, align: 'center' },
                { key: 'name', header: '성명(익명화)', render: (m) => m.nameMasked || <span className={s.muted}>(미입력)</span>, width: 110, align: 'center' },
                { key: 'org', header: '소속', render: (m) => m.org || '-' },
                {
                  key: 'term', header: '임기(최근)', width: 220, align: 'center', render: (m) => {
                    const t = latestTerm(m); const i = termInfo(t);
                    const soon = i.end !== null && i.end >= today && i.end <= stat.soonLimit;
                    return <span className={soon ? s.expire : undefined}>{t || '-'}{(m.terms?.length ?? 0) > 1 ? <span className={s.muted}> 외 {m.terms!.length - 1}회</span> : null}</span>;
                  },
                },
                { key: 'note', header: '비고', render: (m) => noteText(m), width: 180 },
              ]}
            />
            {member && <MemberPanel key={member.id} cmt={cmt} m={member} canEdit={canEdit} isAdmin={isAdmin} onClose={() => setSelMember(null)} />}
          </div>
        </>
      )}

      {sub === '회의 개최 현황' && (
        <div className={s.body}>
          <Table
            rows={meetings}
            rowKey={(m) => m.id}
            selectedKey={selMeeting}
            onRowClick={(m) => setSelMeeting(m.id)}
            columns={[
              { key: 'date', header: '개최일', render: (m) => m.dateText || m.date || '-', width: 200, align: 'center' },
              { key: 'mode', header: '방식', render: (m) => m.mode || '-', width: 70, align: 'center' },
              { key: 'att', header: '재적/출석', render: (m) => `${m.enrolled ?? '-'} / ${m.attended ?? '-'}`, width: 90, align: 'center' },
              { key: 'cnt', header: '안건 수', render: (m) => m.agendaCount ?? '-', width: 70, align: 'center' },
              { key: 'ag', header: '안건', render: (m) => <span className={s.clip}>{m.agendaTitles || '-'}</span> },
              { key: 'doc', header: '공문번호', render: (m) => m.docNo || '-', width: 190 },
            ]}
          />
          {meeting && <MeetingPanel key={meeting.id} cmt={cmt} m={meeting} canEdit={canEdit} isAdmin={isAdmin} onClose={() => setSelMeeting(null)} />}
        </div>
      )}

      {sub === '심의결과' && <ReviewsTable cmt={cmt} rows={reviews} />}
      {sub === '수정 이력' && <CommitteeHistory cmt={cmt} />}
    </div>
  );
}

/* ---------- 위원회 항목 즉시 저장 입력칸 ---------- */

type DocSub = 'members' | 'meetings';
function useSaver(cmt: Cmt, sub: DocSub, id: string, label: string) {
  const toast = useToast();
  return async (data: Record<string, unknown>, field: string, before: string, after: string) => {
    try {
      await saveCommitteeDoc(cmt, sub, id, data, `${label} / ${field}`, before, after);
      return true;
    } catch (e) {
      toast(`저장 실패 / ${field} / ${errorText(e)}`);
      return false;
    }
  };
}

function useDraftValue(docVal: string) {
  const [v, setV] = useState(docVal);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setV(docVal); }, [docVal]);
  return { v, setV, editing };
}

function CText({ value, label, canEdit, onSave, multiline, placeholder = '(작성 필요)', numeric }: {
  value: unknown; label: string; canEdit: boolean; multiline?: boolean; placeholder?: string; numeric?: boolean;
  onSave: (v: unknown, before: string, after: string) => Promise<boolean>;
}) {
  const docVal = show(value);
  const { v, setV, editing } = useDraftValue(docVal);
  const commit = async () => {
    editing.current = false;
    const val = v.trim();
    if (!canEdit || val === docVal) return;
    const out = numeric ? (parseMoney(val) ?? (val === '' ? null : val)) : val;
    if (!(await onSave(out, docVal, val))) setV(docVal);
  };
  const common = { value: v, readOnly: !canEdit, placeholder, 'aria-label': label, onFocus: () => { editing.current = true; }, onBlur: () => void commit() };
  return multiline
    ? <TextArea {...common} onChange={(e) => setV(e.target.value)} />
    : <TextInput {...common} inputMode={numeric ? 'numeric' : undefined} onChange={(e) => setV(e.target.value)} />;
}

function CAuto({ value, label, kind, canEdit, onSave }: {
  value: unknown; label: string; kind: EntryKind; canEdit: boolean; onSave: (v: string, before: string) => Promise<boolean>;
}) {
  const docVal = show(value);
  const { v, setV, editing } = useDraftValue(docVal);
  return (
    <AutoField
      kind={kind} value={v} readOnly={!canEdit} aria-label={label}
      onFocus={() => { editing.current = true; }}
      onValue={setV}
      onCommit={async (val) => {
        editing.current = false;
        if (!canEdit || val === docVal) return;
        if (!(await onSave(val, docVal))) setV(docVal);
      }}
    />
  );
}

function CSelect({ value, label, options, canEdit, onSave }: {
  value: unknown; label: string; options: string[]; canEdit: boolean; onSave: (v: string, before: string) => Promise<boolean>;
}) {
  const docVal = show(value);
  const [v, setV] = useState(docVal);
  useEffect(() => setV(docVal), [docVal]);
  const opts = v && !options.includes(v) ? [...options, v] : options;
  return (
    <Select
      options={opts} value={v} disabled={!canEdit} aria-label={label}
      onChange={async (e) => { const val = e.target.value; setV(val); if (!(await onSave(val, docVal))) setV(docVal); }}
    />
  );
}

function MemberPanel({ cmt, m, canEdit, isAdmin, onClose }: { cmt: Cmt; m: MemberDoc; canEdit: boolean; isAdmin: boolean; onClose: () => void }) {
  const toast = useToast();
  const label = `위원 ${m.nameMasked || m.id}`;
  const save = useSaver(cmt, 'members', m.id, label);
  const terms = [...(m.terms ?? [])];
  const latest = latestTerm(m);
  const latestIdx = terms.lastIndexOf(latest);
  const setTerm = async (val: string, before: string) => {
    const next = [...terms];
    if (latestIdx >= 0) next[latestIdx] = val; else next.push(val);
    return save({ terms: next.filter(Boolean) }, '임기', before, val);
  };
  return (
    <aside className={`${ui.card} ${s.panel}`}>
      <div className={s.panelHead}><span>위원 정보</span><Button variant="ghost" onClick={onClose}>닫기</Button></div>
      <div className={s.panelBody}>
        <Field label="성명(익명화)" hint="예: 홍○동 (실명 저장 안 함)"><CText value={m.nameMasked} label="성명(익명화)" canEdit={canEdit} onSave={(v, b, a) => save({ nameMasked: v }, '성명(익명화)', b, a)} /></Field>
        <Field label="구분"><CSelect value={m.role} label="구분" options={['위원장', '위원', '간사']} canEdit={canEdit} onSave={(v, b) => save({ role: v }, '구분', b, v)} /></Field>
        <Field label="소속"><CText value={m.org} label="소속" canEdit={canEdit} onSave={(v, b, a) => save({ org: v }, '소속', b, a)} /></Field>
        <Field label="임기(최근)" hint="날짜 기간 또는 연월 기간 / 현 임기는 끝 비움 (예: 2026.01.~)">
          <CAuto value={latest} label="임기" kind="term" canEdit={canEdit} onSave={setTerm} />
        </Field>
        {terms.length > 1 && <Field label="이전 임기"><div className={s.terms}>{terms.filter((_, i) => i !== latestIdx).join(' / ')}</div></Field>}
        {canEdit && (
          <Field label="새 임기 추가">
            <CAuto value="" label="새 임기" kind="term" canEdit={canEdit} onSave={(val) => save({ terms: [...terms, val] }, '임기 추가', '', val)} />
          </Field>
        )}
        <Field label="비고"><CText value={noteText(m)} label="비고" canEdit={canEdit} multiline onSave={(v, b, a) => save({ note: String(v) ? [String(v)] : [] }, '비고', b, a)} /></Field>
      </div>
      {canEdit && (
        <div className={s.panelFoot}>
          <AdminOnly isAdmin={isAdmin}><Button
            variant="ghost" disabled={!isAdmin}
            onClick={async () => {
              if (!window.confirm(`${label} 삭제`)) return;
              try { await deleteCommitteeDoc(cmt, 'members', m.id, `${label} 삭제`, `${m.nameMasked ?? ''} / ${m.org ?? ''} / ${latest}`); onClose(); } catch (e) { toast(`삭제 실패 / ${errorText(e)}`); }
            }}
          >위원 삭제</Button></AdminOnly>
        </div>
      )}
    </aside>
  );
}

function MeetingPanel({ cmt, m, canEdit, isAdmin, onClose }: { cmt: Cmt; m: MeetingDoc; canEdit: boolean; isAdmin: boolean; onClose: () => void }) {
  const toast = useToast();
  const label = `회의 ${m.date || '(개최일 미입력)'}`;
  const save = useSaver(cmt, 'meetings', m.id, label);
  const num = (k: keyof MeetingDoc & string, l: string) => (
    <Field label={l}><CText value={m[k]} label={l} numeric canEdit={canEdit} onSave={(v, b, a) => save({ [k]: v }, l, b, a)} /></Field>
  );
  return (
    <aside className={`${ui.card} ${s.panel}`}>
      <div className={s.panelHead}><span>회의 정보</span><Button variant="ghost" onClick={onClose}>닫기</Button></div>
      <div className={s.panelBody}>
        <Field label="개최일" hint="기간형 서면회의는 기간 입력 (예: 2025.01.13.~2025.01.17.)">
          <CAuto
            value={m.dateText || m.date} label="개최일" kind="dateOrPeriod" canEdit={canEdit}
            onSave={(val, before) => {
              const p = parsePeriod(val);
              const one = parseDate(val);
              const start = p ? formatDate(p.start) : one ? formatDate(one) : val;
              return save({ dateText: val, date: start }, '개최일', before, val);
            }}
          />
        </Field>
        <Field label="방식"><CSelect value={m.mode} label="방식" options={['대면', '서면', '비대면']} canEdit={canEdit} onSave={(v, b) => save({ mode: v }, '방식', b, v)} /></Field>
        {num('enrolled', '재적')}
        {num('attended', '출석')}
        {num('agendaCount', '안건 수')}
        <Field label="안건"><CText value={m.agendaTitles} label="안건" multiline canEdit={canEdit} onSave={(v, b, a) => save({ agendaTitles: v }, '안건', b, a)} /></Field>
        <Field label="결과"><CText value={m.resultText} label="결과" canEdit={canEdit} onSave={(v, b, a) => save({ resultText: v }, '결과', b, a)} /></Field>
        <Field label="공문번호"><CAuto value={m.docNo} label="공문번호" kind="doc" canEdit={canEdit} onSave={(v, b) => save({ docNo: v }, '공문번호', b, v)} /></Field>
      </div>
      {canEdit && (
        <div className={s.panelFoot}>
          <AdminOnly isAdmin={isAdmin}><Button
            variant="ghost" disabled={!isAdmin}
            onClick={async () => {
              if (!window.confirm(`${label} 삭제`)) return;
              try { await deleteCommitteeDoc(cmt, 'meetings', m.id, `${label} 삭제`, `${m.dateText || m.date || ''} / ${m.agendaTitles ?? ''}`); onClose(); } catch (e) { toast(`삭제 실패 / ${errorText(e)}`); }
            }}
          >회의 삭제</Button></AdminOnly>
        </div>
      )}
    </aside>
  );
}

function ReviewsTable({ cmt, rows }: { cmt: Cmt; rows: ReviewDoc[] }) {
  const years = [...new Set(rows.map((r) => String(r.year ?? '')).filter(Boolean))].sort().reverse();
  const [year, setYear] = useState('');
  const list = year ? rows.filter((r) => String(r.year) === year) : rows;
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>연도</span>
        <div style={{ width: 160 }}><Select options={years} value={year} placeholder="전체" onChange={(e) => setYear(e.target.value)} /></div>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{list.length}건 / 심의 상세는 조회 전용</span>
      </div>
      <Table
        rows={list}
        rowKey={(r) => r.id}
        columns={cmt === 'irb' ? [
          { key: 'mt', header: '회의일', render: (r) => r.meetingDate || '-', width: 110, align: 'center' },
          { key: 'raw', header: '회차(일자)', render: (r) => r.meeting || '-', width: 140, align: 'center' },
          { key: 'kind', header: '구분', render: (r) => r.kind || '-', width: 90, align: 'center' },
          { key: 'title', header: '연구과제명', render: (r) => r.projectTitle || '-' },
          { key: 'pi', header: '연구책임자', render: (r) => r.pi || '-', width: 100, align: 'center' },
          { key: 'rv', header: '심의위원(익명화)', render: (r) => r.reviewerMasked || '-', width: 110, align: 'center' },
          { key: 'res', header: '심의결과', render: (r) => <Badge tone={resultTone(r.result ?? '')}>{r.result || '-'}</Badge>, width: 120, align: 'center' },
        ] : [
          { key: 'ym', header: '연월', render: (r) => (r.year ? `${r.year}.${String(r.month ?? '').padStart(2, '0')}.` : '-'), width: 90, align: 'center' },
          { key: 'title', header: '심의 신청명', render: (r) => r.projectTitle || '-' },
          { key: 'no', header: '심의승인번호', render: (r) => r.reviewNo || '-', width: 110, align: 'center' },
          { key: 'pid', header: '관리번호', render: (r) => (r.projectId ? <a href={`#/projects/${r.projectId}`}>{r.projectId}</a> : '-'), width: 100, align: 'center' },
          { key: 'res', header: '심의결과', render: (r) => <Badge tone={resultTone(r.result ?? '')}>{r.result || '-'}</Badge>, width: 120, align: 'center' },
        ]}
      />
    </>
  );
}

function CommitteeHistory({ cmt }: { cmt: Cmt }) {
  const { data, loading } = useCommitteeHistory(cmt);
  if (!loading && !data.length) return <div className={ui.notice}>수정 이력 없음 / 이관 이후 앱에서 고친 내용부터 기록</div>;
  return (
    <Table
      rows={data}
      rowKey={(r) => r.id}
      columns={[
        { key: 'at', header: '일시', render: (r) => r.at, width: 150 },
        { key: 'by', header: '수정자', render: (r) => <span title={r.by}>{r.byName || r.by}</span>, width: 120, align: 'center' },
        { key: 'field', header: '항목', render: (r) => r.field, width: 240 },
        { key: 'b', header: '변경 전', render: (r) => r.before || <span style={{ color: 'var(--muted)' }}>(빈 칸)</span> },
        { key: 'a', header: '변경 후', render: (r) => r.after || <span style={{ color: 'var(--muted)' }}>(빈 칸)</span> },
      ]}
    />
  );
}

/** 삭제는 관리자만 (편집자: 비활성 + 안내, 2026.12.21.) */
function AdminOnly({ isAdmin, children }: { isAdmin: boolean; children: React.ReactNode }) {
  if (isAdmin) return <>{children}</>;
  return <span className={ui.tip} data-tip="삭제는 관리자만 가능" title="삭제는 관리자만 가능" aria-label="삭제는 관리자만 가능">{children}</span>;
}
