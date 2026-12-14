import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { checkReviewNoVsYm, formatDate, formatDateTime, parseMoney, reviewNoDisplay } from '../domain/fields';
import { checkEvaluation } from '../domain/stages';
import { EVIDENCE_CATEGORIES, fieldLabel, type ReviewFlag } from '../domain/types';
import s from './Projects.module.css';
import { Badge, Button, Field, Table, TextInput, ui, useToast } from '../components';
import { PRE_REGULATION_LABEL, REGIMES, compareExcelRegime, regimeResultLabel, regimeTitle, type RegimeResult } from '../domain/regimes';
import { ProgressTab } from './Progress';
import { ChangesTab } from './Changes';
import { changeStatusLabel, changeSummaryText, changesComplete, type ChangeRecord } from '../domain/changes';
import { useAuth } from '../app/auth';
import {
  TYPE_LABEL, TYPE_SHORT, errorText, flagsAfter, saveProject, useHistory, useProjects, useResearchMeetingDates,
  type FieldUpdate, type ProjectDoc, type ProjectType,
} from '../data/store';
import { derive, periodDates, type Derived } from './projectDerive';
import { EAuto, EMoney, EOX, ESelect, EText, EditProvider, Need, useEdit } from './projectEdit';

const TYPE_COLOR: Record<ProjectType, string> = { A: 'var(--type-a)', B: 'var(--type-b)', C: 'var(--type-c)' };

type Tab = '항목' | '진행 프로세스' | '변경 이력' | '근거 기록' | '수정 이력';

const stageTone = (t: string) => (t === 'over' || t === 'missing' ? 'over' : t === 'soon' || t === 'late' ? 'late' : 'neutral') as 'over' | 'late' | 'neutral';

export function Projects() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: projects, loading, error } = useProjects();
  const meetingDates = useResearchMeetingDates();
  const [seg, setSeg] = useState<'과제별' | '진행현황'>('과제별');
  const [q, setQ] = useState('');
  const [type, setType] = useState<ProjectType | 'ALL'>('ALL');
  const [onlyFlag, setOnlyFlag] = useState(false);

  const rows = useMemo(() => projects.map((p) => ({ p, d: derive(p, meetingDates) })), [projects, meetingDates]);
  const flagCount = projects.filter((p) => p.reviewFlags?.length).length;
  const counts = useMemo(() => {
    const c = { ALL: projects.length, A: 0, B: 0, C: 0 };
    projects.forEach((p) => { if (p.type in c) c[p.type]++; });
    return c;
  }, [projects]);

  const list = rows.filter(({ p }) => type === 'ALL' || p.type === type)
    .filter(({ p }) => !q || [p.id, p.title, p.pi, p.dept].some((v) => String(v ?? '').includes(q)))
    .filter(({ p }) => !onlyFlag || !!p.reviewFlags?.length)
    .filter(({ d }) => seg === '과제별' || d.sum.inProgress);
  if (seg === '진행현황') list.sort((a, b) => (a.d.sum.next?.due ?? '9').localeCompare(b.d.sum.next?.due ?? '9'));

  const current = rows.find((r) => r.p.id === id) ?? (id ? undefined : rows[0]);

  if (loading) return <div className={s.layout}><div className={s.loading}>과제 불러오는 중</div></div>;
  if (error) return <div className={s.layout}><div className={`${ui.notice} ${s.loadErr}`}>과제 불러오기 실패 / {error}</div></div>;

  return (
    <div className={s.layout}>
      <aside className={s.side}>
        <div className={s.sideTop}>
          <div className={ui.segment} role="group">
            {(['과제별', '진행현황'] as const).map((v) => (
              <button key={v} aria-pressed={seg === v} onClick={() => setSeg(v)}>{v}</button>
            ))}
          </div>
          <input className={`${ui.input} ${s.search}`} placeholder="관리번호·과제명·연구책임자·부서 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className={s.chips}>
            {(['ALL', 'A', 'B', 'C'] as const).map((t) => (
              <button key={t} className={ui.chip} aria-pressed={type === t} onClick={() => setType(t)}>
                {t === 'ALL' ? '전체' : TYPE_SHORT[t]} <span className={ui.chipCount}>{counts[t]}</span>
              </button>
            ))}
            <button className={ui.chip} aria-pressed={onlyFlag} onClick={() => setOnlyFlag((v) => !v)} title="이관 시 해석 불가·상이 값이 있는 과제만 보기">
              확인 필요 <span className={ui.chipCount}>{flagCount}</span>
            </button>
          </div>
        </div>
        <div className={s.list}>
          {list.map(({ p, d }) => (
            <Link key={p.id} to={`/projects/${p.id}`} className={`${s.item} ${p.id === current?.p.id ? s.sel : ''}`}>
              <div className={s.itemTop}>
                <span className={s.pid} style={{ color: TYPE_COLOR[p.type] }}>{p.id}</span>
                {!!p.reviewFlags?.length && <Badge tone="conditional">확인 필요 {p.reviewFlags.length}</Badge>}
                {seg === '진행현황' && d.sum.next
                  ? <Badge tone={stageTone(d.sum.next.tone)}>{d.sum.next.status}</Badge>
                  : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{TYPE_LABEL[p.type]}</span>}
              </div>
              <div className={s.itemTitle}>{p.title}</div>
              <div className={s.itemMeta}>
                <span>연구책임자 {p.pi || '-'}</span>
                <span>{seg === '진행현황' ? `${d.sum.next?.name ?? ''} ${d.sum.next?.dueLabel ?? ''}` : listRegime(d.reg)}</span>
              </div>
            </Link>
          ))}
          {list.length === 0 && <div className={s.empty}>{projects.length ? '검색 결과 없음' : '과제 없음 / 관리 화면에서 이관 데이터 가져오기'}</div>}
        </div>
      </aside>
      {current
        ? <Detail key={current.p.id} p={current.p} d={current.d} />
        : <section className={s.detail}><div className={ui.notice}>{id ? `관리번호 ${id} 과제 없음` : '과제 없음'} <Button variant="ghost" onClick={() => nav('/projects')}>목록으로</Button></div></section>}
    </div>
  );
}

function listRegime(r: RegimeResult): string {
  if (r.status === 'ok') return REGIMES[r.regime].label;
  if (r.status === 'pre') return PRE_REGULATION_LABEL;
  if (r.status === 'excluded') return '판별 제외(수탁)';
  return '판별 불가';
}

/** 적용 규정 표시 (상세 헤더·항목 탭 공통) */
function regimeText(r: RegimeResult): string {
  if (r.status === 'ok') return regimeTitle(r.regime);
  if (r.status === 'excluded') return '수탁연구 / 발주처 계약조건 (제27조)';
  return regimeResultLabel(r);
}

function Detail({ p, d }: { p: ProjectDoc; d: Derived }) {
  const [tab, setTab] = useState<Tab>('항목');
  const toast = useToast();
  const auth = useAuth();
  const isAdmin = auth.role === 'admin';
  const canEdit = auth.role === 'admin' || auth.role === 'editor';
  const [saving, setSaving] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: string; msg?: string }>({ state: 'idle' });
  /** 변경 저장으로 바뀐 값 강조 (머리 카드 연구책임자·연구기간·주요 기한) */
  const [hit, setHit] = useState({ pi: false, period: false });
  const { reg: result, period, dues } = d;
  const reg = result.status === 'ok' ? REGIMES[result.regime] : null;
  const mismatch = compareExcelRegime(result.regime, p.excelRegimeLabel);
  const flags = p.reviewFlags ?? [];
  const changes = p.changes ?? [];

  /** 저장 (실패 시 안내, false 반환) — flags 를 주지 않으면 고친 항목의 확인 필요 자동 해제 */
  const save = async (updates: FieldUpdate[], nextFlags?: ReviewFlag[]): Promise<boolean> => {
    if (!canEdit) return false;
    setSaving({ state: 'saving' });
    try {
      await saveProject(p, updates, nextFlags ?? flagsAfter(p, updates.map((u) => u.path)));
      setSaving({ state: 'saved', at: formatDateTime(new Date()) });
      return true;
    } catch (e) {
      const msg = errorText(e);
      setSaving({ state: 'error', msg });
      toast(`저장 실패 / ${updates[0]?.label ?? ''} / ${msg}`);
      return false;
    }
  };

  const resolveFlag = async (f: ReviewFlag) => {
    const next = flags.filter((g) => !(g.field === f.field && g.message === f.message));
    if (await save([], next)) toast(`확인 필요 해제 / ${fieldLabel(f.field)}`);
  };

  return (
    <EditProvider value={{ p, canEdit, save }}>
      <section className={s.detail}>
        <div className={`${ui.card} ${s.headCard}`}>
          <div className={s.badges}>
            <span className={s.idBadge} style={{ background: TYPE_COLOR[p.type] }}>{p.id}</span>
            <Badge tone="neutral">{TYPE_LABEL[p.type]}</Badge>
            {reg ? <Badge tone="done">{reg.label}</Badge> : <Badge tone="conditional">{result.status === 'pre' ? '규정 시행 전' : result.status === 'excluded' ? '판별 제외' : '판별 불가'}</Badge>}
            {!!flags.length && <Badge tone="over">확인 필요 {flags.length}</Badge>}
            <span className={s.saveState} role="status">
              {saving.state === 'saving' && '저장 중'}
              {saving.state === 'saved' && `저장됨 ${saving.at}`}
              {saving.state === 'error' && <span className={s.saveErr}>저장 실패 / {saving.msg}</span>}
              {!canEdit && '열람 전용'}
            </span>
          </div>
          <h1 className={s.h1}>{p.title}</h1>
          <div className={s.info}>
            <div><div className={s.infoLabel}>연구책임자</div><div className={`${s.infoVal} ${hit.pi ? s.hit : ''}`}>{p.pi || '-'}</div></div>
            <div><div className={s.infoLabel}>연구기관</div><div className={s.infoVal}>{p.org || '-'}</div></div>
            <div><div className={s.infoLabel}>담당부서</div><div className={s.infoVal}>{p.dept || '-'}</div></div>
            <div><div className={s.infoLabel}>연구기간</div><div className={`${s.infoVal} ${hit.period ? s.hit : ''}`}>{period ? `${formatDate(period.start)}~${formatDate(period.end)}` : p.periodFinal || p.periodInitial || '-'}</div></div>
          </div>
          <div className={s.regBox}>
            <div>
              <div className={s.regLabel}>적용 규정</div>
              <div className={s.regVal}>{regimeText(result)}</div>
            </div>
            <div>
              <div className={s.regLabel}>판단 근거</div>
              <div className={s.regVal}>{result.basis}</div>
            </div>
            <div>
              <div className={s.regLabel}>주요 기한</div>
              <div className={s.regVal}>
                {dues.length ? <ul>{dues.map((x) => <li key={x}><span className={hit.period ? s.hit : undefined}>{x}</span></li>)}</ul> : '-'}
              </div>
            </div>
          </div>
          {mismatch?.level === 'warn' && <div className={`${ui.notice} ${s.warn}`}>{mismatch.text}</div>}
          {!!flags.length && (
            <div className={`${ui.notice} ${s.warn}`}>
              <strong>확인 필요 {flags.length}건</strong> (이관 시 원문 유지 / 해당 항목을 고치면 자동 해제, 고칠 항목이 없으면 [확인 완료])
              <ul className={s.flagList}>
                {flags.map((f, i) => (
                  <li key={`${f.field}-${i}`}>
                    <b>{fieldLabel(f.field)}</b> {f.message}
                    {canEdit && <button type="button" className={s.flagDone} onClick={() => void resolveFlag(f)}>확인 완료</button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className={ui.tabs} role="tablist">
            {(['항목', '진행 프로세스', '변경 이력', '근거 기록', '수정 이력'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}{t === '변경 이력' && changes.length ? ` ${changes.length}` : ''}</button>
            ))}
          </div>
        </div>

        {tab === '항목' && <ItemsTab d={d} onOpenChanges={() => setTab('변경 이력')} />}
        {tab === '진행 프로세스' && <ProgressTab p={p} d={d} />}
        {tab === '변경 이력' && (
          <ChangesTab
            changes={changes}
            changeStatus={p.changeStatus}
            current={{ period: p.periodFinal || p.periodInitial || '', pi: p.pi ?? '' }}
            isAdmin={isAdmin}
            canEdit={canEdit}
            onStatus={async (st) => save([{ path: 'changeStatus', value: st, label: '연구과제 변경 상태', before: changeStatusLabel([], p.changeStatus), after: changeStatusLabel([], st) }])}
            onRemove={async (i) => {
              const next = changes.filter((_, j) => j !== i).map((c, k) => ({ ...c, seq: k + 1 }));
              return save([{
                path: 'changes', value: next, label: `변경 기록 ${i + 1}회 삭제`, before: changeSummaryText(changes[i]), after: '삭제',
              }, ...(next.length ? [] : [{ path: 'changeStatus', value: '미입력', label: '연구과제 변경 상태', before: '있음', after: '미입력' }])]);
            }}
            onSave={async (index, c, e) => {
              const next: ChangeRecord[] = index === null ? [...changes, { ...c, seq: changes.length + 1 }] : changes.map((x, k) => (k === index ? { ...c, seq: k + 1 } : x));
              const updates: FieldUpdate[] = [{
                path: 'changes', value: next, label: `변경 기록 ${(index ?? changes.length) + 1}회${index === null ? ' 추가' : ' 수정'}`,
                before: index === null ? '' : changeSummaryText(changes[index]), after: changeSummaryText(c),
              }];
              if (p.changeStatus !== '있음') updates.push({ path: 'changeStatus', value: '있음', label: '연구과제 변경 상태', before: changeStatusLabel([], p.changeStatus), after: '있음' });
              // 연구기간 변경 → 연구기간(최종)·종료일 갱신(기한 재계산) / 연구책임자 변경(심의 승인) → 연구책임자 갱신
              if (e.periodFinal && e.periodFinal !== p.periodFinal) {
                updates.push({ path: 'periodFinal', value: e.periodFinal, label: '연구기간(최종)' }, ...periodDates(p, 'periodFinal', e.periodFinal));
              }
              if (e.pi && e.pi !== p.pi) updates.push({ path: 'pi', value: e.pi, label: '연구책임자' });
              // 이관 회차: 모든 회차에 변경 항목·구분이 채워지면 확인 필요(changes) 해제
              const nextFlags = changesComplete(next) ? flags.filter((f) => f.field !== 'changes') : flags;
              const ok = await save(updates, nextFlags);
              if (ok) setHit({ pi: !!e.pi, period: !!e.periodFinal });
              return ok;
            }}
          />
        )}
        {tab === '근거 기록' && <EvidenceTab p={p} />}
        {tab === '수정 이력' && <HistoryTab p={p} />}
      </section>
    </EditProvider>
  );
}

function Section({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <div className={`${ui.card} ${s.section}`}>
      <div className={s.sectionTitle}><span className={s.sectionBar} style={{ background: color }} />{title}</div>
      {children}
    </div>
  );
}

/** 평가위원 점수 "82, 79, 83" → evaluators (이름은 순서대로 유지) + 평균 */
function ScoresField() {
  const { p, canEdit, save } = useEdit();
  const evs = p.evaluation?.evaluators ?? [];
  const docVal = evs.map((e) => (typeof e.score === 'number' ? String(e.score) : '')).filter(Boolean).join(', ');
  const [v, setV] = useState(docVal);
  const [focus, setFocus] = useState(false);
  const shown = focus ? v : docVal;
  return (
    <TextInput
      value={shown} readOnly={!canEdit} placeholder="(작성 필요) 예: 82, 79, 83" aria-label="평가위원 점수"
      onFocus={() => { setFocus(true); setV(docVal); }}
      onChange={(e) => setV(e.target.value)}
      onBlur={async () => {
        setFocus(false);
        const scores = v.split(/[,\s/]+/).map((x) => x.trim()).filter(Boolean).map((x) => parseMoney(x) !== null ? Number(x) : NaN).filter((n) => Number.isFinite(n));
        const text = scores.join(', ');
        if (!canEdit || text === docVal) return;
        const next = scores.map((score, i) => ({ name: evs[i]?.name ?? '', score }));
        const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
        await save([
          { path: 'evaluation.evaluators', value: next, label: '평가위원 점수', before: docVal, after: text },
          { path: 'evaluation.average', value: avg, label: '평균점수(자동)', after: avg === null ? '' : String(avg) },
        ]);
      }}
    />
  );
}

function ItemsTab({ d, onOpenChanges }: { d: Derived; onOpenChanges: () => void }) {
  const { p } = useEdit();
  const { period, reg: result, stages } = d;
  const reviewWarn = checkReviewNoVsYm(p.review?.no, p.review?.ym);
  const ev = checkEvaluation(d.input, result.regime);
  const pubDue = stages.find((st) => st.key === 'publication');
  /** 항목 비고 (이관 시 칸에서 분리한 메모 등) */
  const rk = (f: string) => (p.remarks?.[f] ? `비고: ${p.remarks[f]}` : undefined);
  const ext = (f: string) => !!p.externalDocs?.includes(f);
  const docField = (path: string, label: string) => (
    <Field label={label} hint={rk(path)}>
      <EAuto path={path} label={label} kind="doc" validate={!ext(path)} />
      {ext(path) && <div className={ui.fieldNeed} style={{ color: 'var(--muted)' }}>외부 기관 문서 (형식 검사 제외)</div>}
    </Field>
  );
  const dateField = (path: string, label: string) => <Field label={label} hint={rk(path)}><EAuto path={path} label={label} kind="date" /></Field>;
  const isC = p.type === 'C';
  return (
    <>
      <Section title="기본정보" color="var(--silver)">
        <Field label="연구과제명"><EText path="title" label="연구과제명" /></Field>
        <Field label="연구책임자"><EText path="pi" label="연구책임자" /></Field>
        <Field label={isC ? '발주기관' : '연구기관'}>{isC ? <EText path="trust.orderer" label="발주기관" /> : <EText path="org" label="연구기관" />}</Field>
        <Field label="담당부서"><EText path="dept" label="담당부서" /></Field>
        <Field label="연구기간(최초)"><EAuto path="periodInitial" label="연구기간(최초)" kind="period" extra={(v) => periodDates(p, 'periodInitial', v)} /></Field>
        <Field label="연구기간(최종)"><EAuto path="periodFinal" label="연구기간(최종)" kind="period" extra={(v) => periodDates(p, 'periodFinal', v)} /></Field>
        <Field label="연구시작일" auto><TextInput readOnly value={period ? formatDate(period.start) : ''} placeholder="연구기간 입력 시 자동" /></Field>
        <Field label="연구종료일" auto><TextInput readOnly value={period ? formatDate(period.end) : ''} placeholder="연구기간 입력 시 자동" /></Field>
        <Field label={isC ? '금액(원)' : '연구비(원)'}><EMoney path={isC ? 'trust.amount' : 'budget'} label={isC ? '금액' : '연구비'} /></Field>
        <Field label="적용 규정" auto hint={result.basis}><TextInput readOnly value={regimeText(result)} /></Field>
      </Section>

      {isC ? (
        <Section title="수탁" color="var(--green)">
          <Field label="수탁과제 정보요약서"><EOX path="trust.infoSummary" label="수탁과제 정보요약서" /></Field>
          <Field label="결과보고서"><EAuto path="trust.resultReport" label="결과보고서" kind="doc" /></Field>
          <Field label="사업비 지출 증빙"><EOX path="trust.evidence" label="사업비 지출 증빙" /></Field>
          <Field label="정책반영 여부"><EOX path="trust.policyReflected" label="정책반영 여부" /></Field>
          <Field label="학회지 게재 여부"><EOX path="trust.journal" label="학회지 게재 여부" /></Field>
          <Field label="비공개 사유"><EText path="publication.nonPublicReason" label="비공개 사유" multiline /></Field>
        </Section>
      ) : (
        <>
          <Section title="심의" color="var(--green)">
            <Field label="심의명"><ESelect path="reviewName" label="심의명" options={['심의O', '심의X']} /></Field>
            <Field label="심의승인번호" hint={rk('review.no') ?? (reviewNoDisplay(p.review?.no) === '심의 미실시' ? '심의 미실시 (원문 "X")' : 'YYMM-NN 형식')}>
              <EText path="review.no" label="심의승인번호" placeholder="(작성 필요) 예: 2503-04" />
            </Field>
            <Field label="심의 개최연월" hint={rk('review.ym')}>
              <EAuto path="review.ym" label="심의 개최연월" kind="ym" placeholder="(작성 필요) 예: 202503" />
              {reviewWarn && <div className={ui.fieldWarn}>{reviewWarn}</div>}
            </Field>
            <Field label="심의결과"><ESelect path="review.result" label="심의결과" options={['승인', '조건부 승인', '보완 후 재심의', '반려']} /></Field>
            {p.type === 'B' && (
              <>
                <Field label="계약방식"><EText path="contract.method" label="계약방식" /></Field>
                <Field label="계약공람"><EOX path="contract.notice" label="계약공람" /></Field>
                <Field label="계약공람 기록물번호">
                  <EAuto path="contract.noticeDocNo" label="계약공람 기록물번호" kind="doc" />
                  {p.contract?.notice === 'O' && !p.contract?.noticeDocNo?.trim() && <Need>(작성 필요) 계약공람 O / 기록물번호 미입력</Need>}
                </Field>
              </>
            )}
          </Section>
          <Section title="진행" color="var(--black)">
            {docField('reports.kickoff', '착수보고')}
            {docField('reports.interim', '중간보고')}
            <Field label="연구과제 변경" auto hint="회차별 기록은 변경 이력 탭 (제22조)">
              <div className={s.changeLine}>
                <TextInput readOnly value={changeStatusLabel(p.changes, p.changeStatus)} />
                <Button onClick={onOpenChanges}>변경 이력 보기</Button>
              </div>
            </Field>
            {docField('reports.final', '종료보고')}
            {docField('checklist', '연구 추진과정 점검')}
          </Section>
          <Section title="평가·결과물" color="var(--orange)">
            {dateField('evaluation.evalDate', '평가일')}
            <Field label="평가위원 점수" hint={ev.count ? `평가위원 ${ev.count}명${ev.average !== null ? ` / 평균 ${ev.average}점` : ''}${ev.warnings.length ? ` / ${ev.warnings.join(' / ')}` : ''}` : undefined}><ScoresField /></Field>
            <Field label="평균점수" auto><TextInput readOnly value={ev.average === null ? '' : String(ev.average)} /></Field>
            {dateField('evaluation.submittedAt', '평가결과서 제출일')}
            {docField('evaluation.resultDoc', '연구과제 평가결과서')}
            {docField('finalReport.status', '최종보고서')}
            <Field label="최종보고서 제출 지연 신청"><EOX path="finalReport.delayRequested" label="최종보고서 제출 지연 신청" /></Field>
            <Field label="지연 신청 기록물번호">
              <EAuto path="finalReport.delayDocNo" label="지연 신청 기록물번호" kind="doc" />
              {p.finalReport?.delayRequested === 'O' && !p.finalReport?.delayDocNo?.trim() && <Need>(작성 필요) 지연 신청 O / 기록물번호 미입력</Need>}
            </Field>
            {docField('finalReport.docNo', '최종보고서 제출 공문번호')}
            {dateField('finalReport.submittedAt', '최종보고서 제출일')}
            <Field label="평가의견 반영 여부"><EText path="evaluation.reflected" label="평가의견 반영 여부" multiline /></Field>
          </Section>
          <Section title="공개" color="var(--gold)">
            <Field label="공개 여부"><ESelect path="publication.openness" label="공개 여부" options={['공개', '비공개', '부분공개']} /></Field>
            <Field label="홈페이지 게시 기한" auto><TextInput readOnly value={pubDue?.due ? pubDue.dueLabel : ''} /></Field>
            {dateField('publication.openDate', '공개전환일')}
            {dateField('publication.homepageRegisteredAt', '홈페이지 등록일')}
            <Field label="최종보고서(공표)"><EOX path="publication.docs.finalReport" label="최종보고서(공표)" /></Field>
            <Field label="연구결과 평가서"><EOX path="publication.docs.resultEval" label="연구결과 평가서" /></Field>
            <Field label="연구정보요약서"><EOX path="publication.docs.infoSummary" label="연구정보요약서" /></Field>
            <Field label="연구활용 결과보고서"><EOX path="publication.docs.useResult" label="연구활용 결과보고서" /></Field>
            <Field label="비공개요약서"><EOX path="publication.docs.nonPublicSummary" label="비공개요약서" /></Field>
            <Field label="비공개 사유"><EText path="publication.nonPublicReason" label="비공개 사유" multiline /></Field>
          </Section>
        </>
      )}
      <Section title="알리오 공시" color="var(--line)">
        {dateField('alio.eventDate', '알리오 공시 사유발생일')}
        {dateField('alio.postedAt', '알리오 공시일')}
        {docField('alio.basis', '알리오 공시 근거')}
      </Section>
      <Section title="추가 항목" color="var(--line)">
        <Field label="국회요구자료 제출 여부"><EOX path="extra.nationalAssembly" label="국회요구자료 제출 여부" /></Field>
      </Section>
    </>
  );
}

/** 수정 이력 탭 — projects/{id}/history (추가만, 최신순) */
function HistoryTab({ p }: { p: ProjectDoc }) {
  const { data, loading, error } = useHistory(p.id);
  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {p.legacyNote && (
        <details className={ui.notice}>
          <summary style={{ cursor: 'pointer' }}>이관 메모 (엑셀 시트 간 불일치·보충 기록)</summary>
          <pre className={s.legacy}>{p.legacyNote}</pre>
        </details>
      )}
      {error && <div className={ui.notice}>수정 이력 불러오기 실패 / {error}</div>}
      {!loading && !data.length && <div className={ui.notice}>수정 이력 없음 / 이관 이후 앱에서 고친 내용부터 기록</div>}
      {!!data.length && (
        <Table
          rows={data}
          rowKey={(r) => r.id}
          columns={[
            { key: 'at', header: '일시', render: (r) => r.at, width: 150 },
            { key: 'by', header: '수정자', render: (r) => <span title={r.by}>{r.byName || r.by}</span>, width: 120, align: 'center' },
            { key: 'field', header: '항목', render: (r) => r.field, width: 200 },
            { key: 'b', header: '변경 전', render: (r) => r.before || <span style={{ color: 'var(--muted)' }}>(빈 칸)</span> },
            { key: 'a', header: '변경 후', render: (r) => r.after || <span style={{ color: 'var(--muted)' }}>(빈 칸)</span> },
          ]}
        />
      )}
    </div>
  );
}

/** 근거 기록 탭 — 원본 파일은 공유폴더 보관, 앱은 공문번호·파일 경로만 기록 / 기록 기능은 7단계 구현 */
function EvidenceTab({ p }: { p: ProjectDoc }) {
  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className={ui.notice}>원본 파일: 회사 공유폴더 보관 / 앱: 공문번호·파일 경로 기록 (7단계 구현 예정)</div>
      <div className={ui.card}>
        {EVIDENCE_CATEGORIES.map((c) => (
          <div key={c} className={s.fileGroup}>
            <b style={{ paddingTop: 4 }}>{c}</b>
            <div><div className={s.fileName} style={{ color: 'var(--muted)' }}>기록 없음</div></div>
            <span className={ui.tip} data-tip="7단계 구현 예정" aria-label="기록 추가 / 7단계 구현 예정">
              <Button disabled>기록 추가</Button>
            </span>
          </div>
        ))}
        <div style={{ padding: '12px 24px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--line-soft)' }}>
          표준 파일명: {p.id}_분류_YYYYMMDD_원본명
        </div>
      </div>
    </div>
  );
}
