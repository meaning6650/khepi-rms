import { useMemo, useState } from 'react';
import { checkReviewNoVsYm, formatDate, parsePeriod, reviewNoDisplay, todayISO } from '../domain/fields';
import { computeStages } from '../domain/stages';
import { fieldLabel, type ProjectInput } from '../domain/types';
import { Link, useParams } from 'react-router-dom';
import s from './Projects.module.css';
import {
  AutoField, Badge, Button, Drawer, Field, OXSelect, Select, Table, TextArea, TextInput, ui, useToast,
} from '../components';
import { PROJECTS, TYPE_LABEL, TYPE_SHORT, FILES_B20253, FILE_CATEGORIES, HISTORY_B20253, type DummyProject, type ProjectType } from '../dummy/projects';
import { PRE_REGULATION_LABEL, REGIMES, compareExcelRegime, determineRegime, regimeResultLabel, regimeTitle, type RegimeResult } from '../domain/regimes';
import { ProgressTab } from './Progress';
import { ChangesTab } from './Changes';
import { changeStatusLabel, changeSummaryText, changesComplete, type ChangeRecord } from '../domain/changes';
import { useAuth } from '../app/auth';
import { formatDateTime } from '../domain/fields';

const TYPE_COLOR: Record<ProjectType, string> = { A: 'var(--type-a)', B: 'var(--type-b)', C: 'var(--type-c)' };
const P = {
  doc: '(작성 필요) 예: 건강증진연구소-110(2025.10.10.)',
  date: '(작성 필요) 예: 20251010',
  period: '(작성 필요) 예: 20250101-20251231',
  money: '(작성 필요) 예: 50000000',
  text: '(작성 필요)',
};
const won = (n: number) => n.toLocaleString('ko-KR');

type Tab = '항목' | '진행 프로세스' | '변경 이력' | '근거 기록' | '수정 이력';

export function Projects() {
  const { id } = useParams();
  const [seg, setSeg] = useState<'과제별' | '진행현황'>('과제별');
  const [q, setQ] = useState('');
  const [type, setType] = useState<ProjectType | 'ALL'>('ALL');
  const [onlyFlag, setOnlyFlag] = useState(false);
  const flagCount = PROJECTS.filter((p) => p.reviewFlags?.length).length;

  const counts = useMemo(() => {
    const c = { ALL: PROJECTS.length, A: 0, B: 0, C: 0 };
    PROJECTS.forEach((p) => c[p.type]++);
    return c;
  }, []);

  const list = PROJECTS.filter((p) => (type === 'ALL' || p.type === type))
    .filter((p) => !q || [p.id, p.title, p.pi, p.dept].some((v) => v.includes(q)))
    .filter((p) => !onlyFlag || !!p.reviewFlags?.length)
    .filter((p) => seg === '과제별' || (p.nextTone && p.nextTone !== 'done'));
  if (seg === '진행현황') list.sort((a, b) => (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'));

  const current = PROJECTS.find((p) => p.id === (id ?? 'B-2025-3')) ?? PROJECTS[0];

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
          {list.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`} className={`${s.item} ${p.id === current.id ? s.sel : ''}`}>
              <div className={s.itemTop}>
                <span className={s.pid} style={{ color: TYPE_COLOR[p.type] }}>{p.id}</span>
                {!!p.reviewFlags?.length && <Badge tone="conditional">확인 필요 {p.reviewFlags.length}</Badge>}
                {seg === '진행현황' && p.nextStatus
                  ? <Badge tone={p.nextTone === 'over' ? 'over' : p.nextTone === 'late' ? 'late' : 'neutral'}>{p.nextStatus}</Badge>
                  : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{TYPE_LABEL[p.type]}</span>}
              </div>
              <div className={s.itemTitle}>{p.title}</div>
              <div className={s.itemMeta}>
                <span>연구책임자 {p.pi}</span>
                <span>{seg === '진행현황' ? `${p.nextStep} ${p.nextDue ?? ''}` : p.regime ? REGIMES[p.regime].label : p.regimeStatus === 'pre' ? PRE_REGULATION_LABEL : '판별 제외(수탁)'}</span>
              </div>
            </Link>
          ))}
          {list.length === 0 && <div className={s.empty}>검색 결과 없음</div>}
        </div>
      </aside>
      <Detail key={current.id} p={current} />
    </div>
  );
}

/** 항목 탭 입력 중 적용 규정·기한 재계산에 쓰는 값 */
type FormState = {
  periodInitial: string; periodFinal: string;
  reviewName: string; reviewNo: string; reviewYm: string;
  notice: string; noticeDocNo: string;
};

/** 적용 규정 표시 (상세 헤더·항목 탭 공통) */
function regimeText(r: RegimeResult): string {
  if (r.status === 'ok') return regimeTitle(r.regime);
  if (r.status === 'excluded') return '수탁연구 / 발주처 계약조건 (제27조)';
  return regimeResultLabel(r);
}

/** 연구기간·심의 정보 → 연구시작일·종료일, 적용 규정, 주요 기한 재계산 */
function useDerived(p: DummyProject, f: FormState) {
  return useMemo(() => {
    const period = parsePeriod(f.periodFinal) ?? parsePeriod(f.periodInitial);
    const input: ProjectInput = {
      type: p.type, reviewName: f.reviewName, startDate: period?.start ?? null, endDate: period?.end ?? null,
      review: { no: f.reviewNo, ym: f.reviewYm },
    };
    const reg = determineRegime(input);
    const stages = computeStages(input, reg.regime, todayISO());
    const dues = stages.filter((st) => ['finalReport', 'publication', 'checklist'].includes(st.key) && st.due)
      .map((st) => `${st.key === 'publication' ? '결과 공표' : st.key === 'checklist' ? '점검표' : st.name.replace(' 제출', '')} ${st.dueLabel}`);
    return { period, reg, dues };
  }, [p.type, f]);
}

function Detail({ p }: { p: DummyProject }) {
  const [tab, setTab] = useState<Tab>('항목');
  const [drawer, setDrawer] = useState(false);
  const toast = useToast();
  const [form, setForm] = useState<FormState>({
    periodInitial: p.period, periodFinal: p.period,
    reviewName: p.reviewName, reviewNo: p.reviewNo ?? '', reviewYm: p.reviewYm ?? '',
    notice: p.id === 'B-2025-3' ? 'O' : '', noticeDocNo: p.id === 'B-2025-3' ? '건강증진연구소-498(2025.04.25.)' : '',
  });
  const [pi, setPi] = useState(p.pi);
  const [changes, setChanges] = useState<ChangeRecord[]>(p.changes ?? []);
  const [changeStatus, setChangeStatus] = useState<string | undefined>(p.changeStatus);
  const [flags, setFlags] = useState(p.reviewFlags ?? []);
  const [history, setHistory] = useState(p.id === 'B-2025-3' ? HISTORY_B20253 : []);
  /** 변경 저장으로 바뀐 값 강조 (머리 카드 연구책임자·연구기간·주요 기한) */
  const [hit, setHit] = useState({ pi: false, period: false });
  const auth = useAuth();
  const isAdmin = auth.role === 'admin';
  const who = auth.user?.displayName || auth.user?.email || '';
  const logHistory = (field: string, before: string, after: string) =>
    setHistory((h) => [{ at: formatDateTime(new Date()), by: who, field, before, after }, ...h]);
  const { period, reg: result, dues } = useDerived(p, form);
  const reg = result.status === 'ok' ? REGIMES[result.regime] : null;
  const mismatch = compareExcelRegime(result.regime, p.excelRegime);

  return (
    <section className={s.detail}>
      <div className={`${ui.card} ${s.headCard}`}>
        <div className={s.badges}>
          <span className={s.idBadge} style={{ background: TYPE_COLOR[p.type] }}>{p.id}</span>
          <Badge tone="neutral">{TYPE_LABEL[p.type]}</Badge>
          {reg ? <Badge tone="done">{reg.label}</Badge> : <Badge tone="conditional">{result.status === 'pre' ? '규정 시행 전' : result.status === 'excluded' ? '판별 제외' : '판별 불가'}</Badge>}
          {!!flags.length && <Badge tone="over">확인 필요 {flags.length}</Badge>}
        </div>
        <h1 className={s.h1}>{p.title}</h1>
        <div className={s.info}>
          <div><div className={s.infoLabel}>연구책임자</div><div className={`${s.infoVal} ${hit.pi ? s.hit : ''}`}>{pi}</div></div>
          <div><div className={s.infoLabel}>연구기관</div><div className={s.infoVal}>{p.org}</div></div>
          <div><div className={s.infoLabel}>담당부서</div><div className={s.infoVal}>{p.dept}</div></div>
          <div><div className={s.infoLabel}>연구기간</div><div className={`${s.infoVal} ${hit.period ? s.hit : ''}`}>{period ? `${formatDate(period.start)}~${formatDate(period.end)}` : form.periodFinal || '-'}</div></div>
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
              {dues.length ? <ul>{dues.map((d) => <li key={d}><span className={hit.period ? s.hit : undefined}>{d}</span></li>)}</ul> : '-'}
            </div>
          </div>
        </div>
        {mismatch && (
          <div className={`${ui.notice} ${s.warn}`}>
            {mismatch.text}
          </div>
        )}
        {!!flags.length && (
          <div className={`${ui.notice} ${s.warn}`}>
            <strong>확인 필요 {flags.length}건</strong> (이관 시 원문 유지 / 확인 후 수정)
            <ul className={s.flagList}>
              {flags.map((f, i) => <li key={i}><b>{fieldLabel(f.field)}</b> {f.message}</li>)}
            </ul>
          </div>
        )}
        <div className={ui.tabs} role="tablist">
          {(['항목', '진행 프로세스', '변경 이력', '근거 기록', '수정 이력'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}{t === '변경 이력' && changes.length ? ` ${changes.length}` : ''}</button>
          ))}
        </div>
      </div>

      {tab === '항목' && (
        <>
          <ItemsTab p={p} form={form} setForm={setForm} result={result} changeText={changeStatusLabel(changes, changeStatus)} onOpenChanges={() => setTab('변경 이력')} />
          <div className={s.saveBar}>
            <Button onClick={() => setDrawer(true)}>변경내역 확인</Button>
            <Button variant="primary" onClick={() => toast('저장: 5단계(데이터 연결) 이후 제공')}>저장</Button>
          </div>
        </>
      )}
      {tab === '진행 프로세스' && <ProgressTab p={p} />}
      {tab === '변경 이력' && (
        <ChangesTab
          changes={changes}
          changeStatus={changeStatus}
          current={{ period: form.periodFinal || form.periodInitial, pi }}
          isAdmin={isAdmin}
          onStatus={(st) => { logHistory('연구과제 변경 상태', changeStatusLabel([], changeStatus), changeStatusLabel([], st)); setChangeStatus(st); }}
          onRemove={(i) => {
            logHistory(`변경 기록 ${i + 1}회 삭제`, changeSummaryText(changes[i]), '');
            setChanges((prev) => prev.filter((_, j) => j !== i).map((c, k) => ({ ...c, seq: k + 1 })));
          }}
          onSave={(index, c, e) => {
            const next = index === null ? [...changes, { ...c, seq: changes.length + 1 }] : changes.map((x, k) => (k === index ? { ...c, seq: k + 1 } : x));
            logHistory(`변경 기록 ${(index ?? changes.length) + 1}회${index === null ? ' 추가' : ' 수정'}`, index === null ? '' : changeSummaryText(changes[index]), changeSummaryText(c));
            setChanges(next);
            setChangeStatus('있음');
            // 연구기간 변경 → 연구기간(최종)·종료일 갱신(기한 재계산) / 연구책임자 변경(심의 승인) → 연구책임자 갱신
            if (e.periodFinal && e.periodFinal !== form.periodFinal) {
              logHistory('연구기간(최종)', form.periodFinal, e.periodFinal);
              setForm((f) => ({ ...f, periodFinal: e.periodFinal! }));
            }
            if (e.pi && e.pi !== pi) { logHistory('연구책임자', pi, e.pi); setPi(e.pi); }
            setHit({ pi: !!e.pi, period: !!e.periodFinal });
            // 이관 회차: 모든 회차에 변경 항목·구분이 채워지면 확인 필요 해제
            if (changesComplete(next)) setFlags((fl) => fl.filter((f) => f.field !== 'changes'));
          }}
        />
      )}
      {tab === '근거 기록' && <EvidenceTab p={p} />}
      {tab === '수정 이력' && (
        <div style={{ marginTop: 16 }}>
          <Table
            rows={history}
            rowKey={(r) => r.at + r.field}
            columns={[
              { key: 'at', header: '일시', render: (r) => r.at, width: 150 },
              { key: 'by', header: '수정자', render: (r) => r.by, width: 90, align: 'center' },
              { key: 'field', header: '항목', render: (r) => r.field, width: 180 },
              { key: 'b', header: '변경 전', render: (r) => r.before || <span style={{ color: 'var(--muted)' }}>(빈 칸)</span> },
              { key: 'a', header: '변경 후', render: (r) => r.after },
            ]}
          />
        </div>
      )}

      <Drawer
        open={drawer}
        title="변경내역 (저장 전)"
        onClose={() => setDrawer(false)}
        footer={<><Button onClick={() => setDrawer(false)}>닫기</Button><Button variant="primary">저장</Button></>}
      >
        <Table
          rows={[{ f: '최종보고서 제출일', b: '', a: '2026.02.20.' }, { f: '연구기간(최종)', b: '2025.04.07.~2025.10.31.', a: '2025.04.07.~2025.11.06.' }]}
          rowKey={(r) => r.f}
          columns={[
            { key: 'f', header: '항목', render: (r) => r.f },
            { key: 'c', header: '변경', render: (r) => <><div style={{ color: 'var(--muted)', textDecoration: 'line-through' }}>{r.b || '(빈 칸)'}</div><div>{r.a}</div></> },
            { key: 'u', header: '', render: () => <Button variant="ghost">되돌리기</Button>, width: 90 },
          ]}
        />
      </Drawer>
    </section>
  );
}

/** 공문번호 칸 (견본 화면용 자체 상태) — 표준 형식 부서명-번호(YYYY.MM.DD.) */
function DocCell({ initial, external }: { initial: string; external?: boolean }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <AutoField kind="doc" value={v} onValue={setV} validate={!external} />
      {external && <div className={ui.fieldNeed} style={{ color: 'var(--muted)' }}>외부 기관 문서 (형식 검사 제외)</div>}
    </>
  );
}

/** 단일 날짜 칸 (견본 화면용 자체 상태) */
function DateCell({ initial }: { initial: string }) {
  const [v, setV] = useState(initial);
  return <AutoField kind="date" value={v} onValue={setV} />;
}

function Section({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <div className={`${ui.card} ${s.section}`}>
      <div className={s.sectionTitle}><span className={s.sectionBar} style={{ background: color }} />{title}</div>
      {children}
    </div>
  );
}

function ItemsTab({ p, form, setForm, result, changeText, onOpenChanges }: {
  changeText: string; onOpenChanges: () => void;
  p: DummyProject; form: FormState; setForm: (f: (prev: FormState) => FormState) => void; result: RegimeResult;
}) {
  const b = p.id === 'B-2025-3';
  const set = (k: keyof FormState) => (v: string) => setForm((prev) => ({ ...prev, [k]: v }));
  const period = parsePeriod(form.periodFinal) ?? parsePeriod(form.periodInitial);
  const reviewWarn = checkReviewNoVsYm(form.reviewNo, form.reviewYm);
  const noticeNeedsDoc = form.notice === 'O' && !form.noticeDocNo.trim();
  const [delay, setDelay] = useState(b ? 'X' : '');
  const [delayDocNo, setDelayDocNo] = useState('');
  /** 항목 비고 (이관 시 칸에서 분리한 메모 등) */
  const rk = (f: string) => (p.remarks?.[f] ? `비고: ${p.remarks[f]}` : undefined);
  /** 공문번호 칸 견본 값·외부 기관 문서 여부 */
  const dv = (f: string, fallback: string) => p.docValues?.[f] ?? fallback;
  const ext = (f: string) => !!p.externalDocs?.includes(f);
  return (
    <>
      <Section title="기본정보" color="var(--silver)">
        <Field label="연구과제명"><TextInput defaultValue={p.title} /></Field>
        <Field label="연구기간(최초)"><AutoField kind="period" value={form.periodInitial} onValue={set('periodInitial')} /></Field>
        <Field label="연구기간(최종)"><AutoField kind="period" value={form.periodFinal} onValue={set('periodFinal')} /></Field>
        <Field label="연구시작일" auto><TextInput readOnly value={period ? formatDate(period.start) : ''} placeholder="연구기간 입력 시 자동" /></Field>
        <Field label="연구종료일" auto><TextInput readOnly value={period ? formatDate(period.end) : ''} placeholder="연구기간 입력 시 자동" /></Field>
        <Field label="연구비(원)" hint={`${won(p.budget)}원`}><TextInput inputMode="numeric" defaultValue={String(p.budget)} placeholder={P.money} /></Field>
        <Field label="적용 규정" auto hint={result.basis}><TextInput readOnly value={regimeText(result)} /></Field>
      </Section>
      <Section title="심의" color="var(--green)">
        <Field label="심의명"><Select options={['심의O', '심의X']} value={form.reviewName} onChange={(e) => set('reviewName')(e.target.value)} /></Field>
        <Field label="심의승인번호" hint={rk('review.no') ?? reviewNoDisplay(form.reviewNo) === '심의 미실시' ? '심의 미실시 (원문 "X")' : 'YYMM-NN 형식'}><TextInput value={form.reviewNo} onChange={(e) => set('reviewNo')(e.target.value)} placeholder="(작성 필요) 예: 2503-04" /></Field>
        <Field label="심의 개최연월">
          <AutoField kind="ym" value={form.reviewYm} onValue={set('reviewYm')} placeholder="(작성 필요) 예: 202503" />
          {reviewWarn && <div className={ui.fieldWarn}>{reviewWarn}</div>}
        </Field>
        <Field label="심의결과"><Select options={['승인', '조건부 승인', '보완 후 재심의', '반려']} defaultValue={p.reviewResult} /></Field>
        {p.type === 'B' && (
          <>
            <Field label="계약공람"><OXSelect value={form.notice} onChange={(e) => set('notice')(e.target.value)} /></Field>
            <Field label="계약공람 기록물번호">
              <AutoField kind="doc" value={form.noticeDocNo} onValue={set('noticeDocNo')} />
              {noticeNeedsDoc && <div className={ui.fieldNeed}>(작성 필요) 계약공람 O / 기록물번호 미입력</div>}
            </Field>
          </>
        )}
      </Section>
      <Section title="진행" color="var(--black)">
        <Field label="착수보고" hint={rk('reports.kickoff')}><DocCell initial={dv('reports.kickoff', b ? '건강증진연구소-512(2025.04.30.)' : '')} external={ext('reports.kickoff')} /></Field>
        <Field label="중간보고" hint={rk('reports.interim')}><DocCell initial={dv('reports.interim', '')} external={ext('reports.interim')} /></Field>
        <Field label="연구과제 변경" auto hint="회차별 기록은 변경 이력 탭 (제22조)">
          <div className={s.changeLine}>
            <TextInput readOnly value={changeText} />
            <Button onClick={onOpenChanges}>변경 이력 보기</Button>
          </div>
        </Field>
        <Field label="종료보고" hint={rk('reports.final')}><DocCell initial={b ? '건강증진연구소-1302(2025.11.04.)' : ''} /></Field>
      </Section>
      <Section title="평가·결과물" color="var(--orange)">
        <Field label="평가일"><DateCell initial={b ? '2025.10.28.' : ''} /></Field>
        <Field label="평가위원 점수" hint={b ? '평가위원 3명 / 평균 81.3점 / 적격' : undefined}><TextInput defaultValue={b ? '82, 79, 83' : ''} placeholder="(작성 필요) 예: 82, 79, 83" /></Field>
        <Field label="평균점수" auto><TextInput readOnly value={b ? '81.3' : ''} /></Field>
        <Field label="평가결과서 제출일"><DateCell initial={b ? '2025.12.03.' : ''} /></Field>
        <Field label="연구과제 평가결과서"><DocCell initial={b ? '건강증진연구소-1204(2025.12.03.)' : ''} /></Field>
        <Field label="최종보고서"><OXSelect defaultValue={b ? 'O' : ''} /></Field>
        <Field label="최종보고서 제출 지연 신청"><OXSelect value={delay} onChange={(e) => setDelay(e.target.value)} /></Field>
        <Field label="지연 신청 기록물번호">
          <AutoField kind="doc" value={delayDocNo} onValue={setDelayDocNo} />
          {delay === 'O' && !delayDocNo.trim() && <div className={ui.fieldNeed}>(작성 필요) 지연 신청 O / 기록물번호 미입력</div>}
        </Field>
        <Field label="최종보고서 제출 공문번호"><DocCell initial={b ? '건강증진연구소-188(2026.02.20.)' : ''} /></Field>
        <Field label="최종보고서 제출일" hint={rk('finalReport.submittedAt')}><DateCell initial={b ? '2026.02.20.' : ''} /></Field>
        <Field label="평가의견 반영 여부"><TextArea placeholder={P.text} /></Field>
      </Section>
      <Section title="공개" color="var(--gold)">
        <Field label="공개 여부"><Select options={['공개', '비공개', '부분공개']} defaultValue={b ? '공개' : ''} /></Field>
        <Field label="홈페이지 게시 기한" auto><TextInput readOnly value={b ? '2026.05.06.' : ''} /></Field>
        <Field label="공개전환일"><DateCell initial="" /></Field>
        <Field label="홈페이지 등록일"><DateCell initial={b ? '2026.04.28.' : ''} /></Field>
        <Field label="최종보고서(공표)"><OXSelect defaultValue={b ? 'O' : ''} /></Field>
        <Field label="연구결과 평가서"><OXSelect defaultValue={b ? 'O' : ''} /></Field>
        <Field label="연구정보요약서"><OXSelect defaultValue={b ? 'O' : ''} /></Field>
        <Field label="연구활용 결과보고서"><OXSelect /></Field>
        <Field label="비공개요약서"><OXSelect defaultValue={b ? '해당없음' : ''} /></Field>
        <Field label="비공개 사유"><TextArea placeholder={P.text} /></Field>
      </Section>
      <Section title="알리오 공시" color="var(--line)">
        <Field label="알리오 공시 사유발생일"><DateCell initial="" /></Field>
        <Field label="알리오 공시일"><DateCell initial="" /></Field>
      </Section>
      <Section title="추가 항목" color="var(--line)">
        <Field label="국회요구자료 제출 여부"><OXSelect /></Field>
      </Section>
    </>
  );
}

/** 근거 기록 탭 (견본) — 원본 파일은 공유폴더 보관, 앱은 공문번호·파일 경로만 기록 / 기록 기능은 7단계 구현 */
function EvidenceTab({ p }: { p: DummyProject }) {
  const records = p.id === 'B-2025-3' ? FILES_B20253 : [];
  return (
    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className={ui.notice}>원본 파일: 회사 공유폴더 보관 / 앱: 공문번호·파일 경로 기록</div>
      <div className={ui.card}>
        {FILE_CATEGORIES.map((c) => {
          const rs = records.filter((r) => r.category === c);
          return (
            <div key={c} className={s.fileGroup}>
              <b style={{ paddingTop: 4 }}>{c}</b>
              <div>
                {rs.length === 0 && <div className={s.fileName} style={{ color: 'var(--muted)' }}>기록 없음</div>}
                {rs.map((r) => (
                  <div key={r.fileName} className={s.record}>
                    <span className={s.recDoc}>{r.docNo}</span>
                    <span className={s.recName}>{r.fileName}</span>
                    <span className={s.recBy}>{r.by} / {r.at}</span>
                  </div>
                ))}
              </div>
              <span className={ui.tip} data-tip="7단계 구현 예정" aria-label="기록 추가 / 7단계 구현 예정">
                <Button disabled>기록 추가</Button>
              </span>
            </div>
          );
        })}
        <div style={{ padding: '12px 24px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--line-soft)' }}>
          표준 파일명: {p.id}_분류_YYYYMMDD_원본명
        </div>
      </div>
    </div>
  );
}
