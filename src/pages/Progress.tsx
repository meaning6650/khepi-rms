import s from './Progress.module.css';
import { PRE_REGULATION_NOTICE } from '../domain/regimes';
import { Badge, KindBadge, Table, ui, type BadgeTone } from '../components';
import { checkEvaluation, referenceRecords, type StageTone } from '../domain/stages';
import type { ProjectDoc } from '../data/store';
import type { Derived } from './projectDerive';

const TONE_COLOR: Record<StageTone, string> = {
  done: 'var(--green)', na: 'var(--green)', late: 'var(--orange)', over: 'var(--red)', missing: 'var(--red)',
  soon: 'var(--gold)', pending: 'var(--line)', optional: 'var(--line)',
};
const TONE_BADGE: Record<StageTone, BadgeTone> = {
  done: 'done', na: 'done', late: 'late', over: 'over', missing: 'over', soon: 'late', pending: 'neutral', optional: 'neutral',
};

/** 03 진행 프로세스 탭 — stages.ts 계산값 (과제 문서 실시간 반영) */
export function ProgressTab({ p, d }: { p: ProjectDoc; d: Derived }) {
  if (d.reg.status === 'pre') {
    return <div className={ui.notice} style={{ marginTop: 16 }}>{PRE_REGULATION_NOTICE} / 2019.4.18. 연구관리규정 제정 전 시작 / 단계별 기한·이행 상태 산정 안 함</div>;
  }
  if (p.type === 'C') {
    return <div className={`${ui.notice}`} style={{ marginTop: 16 }}>수탁연구 / 결과보고·최종보고는 발주처 계약조건 적용 (제27조) / 계약에 없는 사항은 개발원 규정 준용</div>;
  }
  if (!d.reg.regime) {
    return <div className={ui.notice} style={{ marginTop: 16 }}>적용 규정 판별 불가 / {d.reg.basis} / 연구기간·심의 정보 입력 후 자동 계산</div>;
  }
  const rows = d.stages;
  const { sum } = d;
  const ev = checkEvaluation(d.input, d.reg.regime);
  const refs = referenceRecords(d.input, d.reg.regime);
  const notes = [...new Set(rows.flatMap((r) => r.notes))];

  return (
    <div className={s.wrap}>
      <div className={s.cards}>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>완료</div><div className={`${s.sumNum} ${s.cDone}`}>{sum.done}</div><div className={s.sumSub}>전체 {rows.length}단계</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>지연 완료</div><div className={`${s.sumNum} ${s.cLate}`}>{sum.lateDone}</div><div className={s.sumSub}>기한 후 이행</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>기한 경과·확인 필요</div><div className={`${s.sumNum} ${s.cOver}`}>{sum.attention}</div><div className={s.sumSub}>입력 누락 포함</div></div>
        <div className={`${ui.card} ${s.sum}`}><div className={s.sumLabel}>다음 조치</div><div style={{ fontWeight: 700, fontSize: 16, marginTop: 6 }}>{sum.next?.name ?? '-'}</div><div className={s.sumSub}>{sum.next ? `기한 ${sum.next.dueLabel} / ${sum.next.status}` : '전 단계 완료'}</div></div>
      </div>

      <div className={`${ui.card} ${s.barCard}`}>
        <div className={s.bar}>{rows.map((r) => <span key={r.key} style={{ background: TONE_COLOR[r.tone] }} title={`${r.no}. ${r.name} / ${r.status}`} />)}</div>
        <div className={s.legend}>
          <span><i className={s.dot} style={{ background: 'var(--green)' }} />완료</span>
          <span><i className={s.dot} style={{ background: 'var(--orange)' }} />지연 완료</span>
          <span><i className={s.dot} style={{ background: 'var(--red)' }} />기한 경과·필수 미입력</span>
          <span><i className={s.dot} style={{ background: 'var(--gold)' }} />30일 이내</span>
          <span><i className={s.dot} style={{ background: 'var(--line)' }} />미입력·선택</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}><KindBadge kind="필수" /><KindBadge kind="권고" /><KindBadge kind="해당 시" /></span>
        </div>
      </div>

      {ev.count > 0 && (
        <div className={ev.warnings.length ? `${ui.notice} ${s.warn}` : s.ok}>
          평가위원 {ev.count}명{ev.average !== null ? ` / 평균 ${ev.average}점` : ''}{ev.warnings.length ? ` / ${ev.warnings.join(' / ')}` : ' / 적격 (제23조 제4항)'}
        </div>
      )}
      {notes.map((n) => <div key={n} className={ui.notice}>{n}</div>)}

      <Table
        rows={rows}
        rowKey={(r) => r.key}
        columns={[
          { key: 'no', header: '번호', render: (r) => r.no, width: 56, align: 'center' },
          { key: 'name', header: '단계', width: 220, render: (r) => (
            <><div className={s.stepName}>{r.name} <KindBadge kind={r.kind} /></div><div className={s.art}>{r.article}</div></>
          ) },
          { key: 'content', header: '내용', render: (r) => (
            <div className={s.content}>
              {r.forms && r.forms !== '-' && <div className={s.forms}>{r.forms.split(/,\s*/).map((f) => <Badge key={f} tone="form">{f}</Badge>)}</div>}
              <span className={`${s.value} ${r.value ? '' : s.emptyVal}`}>입력값 {r.value || '없음'}</span>
            </div>
          ) },
          { key: 'due', header: '기한', render: (r) => r.dueLabel, width: 110, align: 'center' },
          { key: 'status', header: '이행 상태', render: (r) => <Badge tone={TONE_BADGE[r.tone]}>{r.status}</Badge>, width: 190, align: 'center' },
        ]}
      />
      {refs.length > 0 && (
        <div className={ui.notice}>
          {refs.map((r) => <div key={r.key}>{r.name} {r.value} / {r.label}</div>)}
        </div>
      )}
    </div>
  );
}
