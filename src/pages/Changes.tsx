import { useState } from 'react';
import s from './Changes.module.css';
import ps from './Progress.module.css';
import { AutoField, Badge, Button, Drawer, Field, Select, Table, TextArea, TextInput, ui, useToast, type BadgeTone } from '../components';
import {
  CHANGE_FORMS, CHANGE_ITEMS, REVIEW_RESULTS, autoBefore, changeEffect, emptyChange, itemLabel, kindOf, missingDoc, summarizeChanges,
  type ChangeEffect, type ChangeItemKey, type ChangeKind, type ChangeRecord,
} from '../domain/changes';
import { formatDateTime } from '../domain/fields';
import { useAuth } from '../app/auth';

type Props = {
  changes: ChangeRecord[];
  onAdd: (c: ChangeRecord, effect: ChangeEffect) => void;
  current: { period: string; pi: string };
};

const kindTone = (k: string): BadgeTone => (k === '심의' ? 'recommended' : k === '통보' ? 'neutral' : 'over');

/** 변경 이력 탭 — 회차별 변경 기록 (projects.changes, 제22조) */
export function ChangesTab({ changes, onAdd, current }: Props) {
  const [open, setOpen] = useState(false);
  const sum = summarizeChanges(changes);
  return (
    <div className={ps.wrap}>
      <div className={ps.cards}>
        <div className={`${ui.card} ${ps.sum}`}><div className={ps.sumLabel}>변경 전체</div><div className={ps.sumNum}>{sum.total}</div><div className={ps.sumSub}>회차 기준</div></div>
        <div className={`${ui.card} ${ps.sum}`}><div className={ps.sumLabel}>심의</div><div className={ps.sumNum}>{sum.review}</div><div className={ps.sumSub}>{CHANGE_FORMS.심의}</div></div>
        <div className={`${ui.card} ${ps.sum}`}><div className={ps.sumLabel}>통보</div><div className={ps.sumNum}>{sum.notice}</div><div className={ps.sumSub}>{CHANGE_FORMS.통보}</div></div>
        <div className={`${ui.card} ${ps.sum}`}><div className={ps.sumLabel}>공문번호 미입력</div><div className={`${ps.sumNum} ${sum.missingDoc ? ps.cOver : ''}`}>{sum.missingDoc}</div><div className={ps.sumSub}>{sum.unknown ? `구분 미정 ${sum.unknown}건 포함 확인 필요` : '통보·신청·결과 통지 공문'}</div></div>
      </div>
      <div className={s.head}>
        <div className={s.headText}>연구과제 변경 이력 (제22조) / 회차별 기록, 항목 체크 시 심의·통보 자동 구분</div>
        <Button variant="primary" onClick={() => setOpen(true)}>변경 기록 추가</Button>
      </div>
      {changes.length === 0 && <div className={ui.notice}>변경 기록 없음</div>}
      <Table
        rows={changes}
        rowKey={(c) => String(c.seq)}
        columns={[
          { key: 'seq', header: '회차', render: (c) => `${c.seq}회`, width: 60, align: 'center' },
          { key: 'kind', header: '구분', render: (c) => <Badge tone={kindTone(c.kind)}>{c.kind || '확인 필요'}</Badge>, width: 90, align: 'center' },
          { key: 'items', header: '변경 항목', render: (c) => (c.items.length ? c.items.map(itemLabel).join(', ') : <span className={s.muted}>(항목 미기재)</span>), width: 200 },
          { key: 'ba', header: '변경 전 → 후', render: (c) => (c.before || c.after ? <><div className={s.before}>{c.before || '-'}</div><div>{c.after || '-'}</div></> : <span className={s.muted}>-</span>) },
          { key: 'date', header: '통보일', render: (c) => c.date || '-', width: 110, align: 'center' },
          {
            key: 'doc', header: '공문번호', width: 250,
            render: (c) => (
              <div className={s.docs}>
                {c.kind !== '심의' && <div><span className={s.dl}>통보</span>{c.noticeDocNo || <span className={s.need}>미입력</span>}</div>}
                {c.kind === '심의' && (
                  <>
                    <div><span className={s.dl}>신청</span>{c.requestDocNo || <span className={s.need}>미입력</span>}</div>
                    <div><span className={s.dl}>결과</span>{c.resultDocNo || <span className={s.need}>미입력</span>}</div>
                  </>
                )}
              </div>
            ),
          },
          { key: 'rv', header: '심의 결과', render: (c) => (c.kind === '심의' ? <>{c.reviewResult || '-'}<div className={s.muted}>{c.reviewNo}</div></> : '-'), width: 110, align: 'center' },
          { key: 'note', header: '비고', render: (c) => c.note || '', width: 160 },
        ]}
      />
      {changes.some(missingDoc) && <div className={`${ui.notice} ${s.warn}`}>공문번호 미입력 {sum.missingDoc}건 / 통보는 통보 공문번호, 심의는 신청·결과 통지 공문번호 입력 필요</div>}
      {open && (
        <ChangeDrawer
          seq={(changes.at(-1)?.seq ?? 0) + 1}
          current={current}
          onClose={() => setOpen(false)}
          onSave={(c) => { onAdd(c, changeEffect(c)); setOpen(false); }}
        />
      )}
    </div>
  );
}

/** 변경 기록 입력 서랍 — 항목 체크 → 구분 자동, 구분별 입력칸 */
function ChangeDrawer({ seq, current, onClose, onSave }: {
  seq: number; current: Props['current']; onClose: () => void; onSave: (c: ChangeRecord) => void;
}) {
  const toast = useToast();
  const email = useAuth().user?.email?.toLowerCase() ?? '';
  const [c, setC] = useState<ChangeRecord>(emptyChange(seq));
  const set = <K extends keyof ChangeRecord>(k: K) => (v: ChangeRecord[K]) => setC((p) => ({ ...p, [k]: v }));
  const kind = kindOf(c.items);

  const toggle = (k: ChangeItemKey) => setC((p) => {
    const items = p.items.includes(k) ? p.items.filter((x) => x !== k) : [...p.items, k];
    const auto = autoBefore(items, current);
    return { ...p, items, kind: kindOf(items), before: auto ?? (autoBefore(p.items, current) === p.before ? '' : p.before) };
  });

  const save = () => {
    if (!c.items.length) { toast('변경 항목을 하나 이상 선택'); return; }
    onSave({ ...c, kind, by: email, at: formatDateTime(new Date()) });
    const e = changeEffect({ ...c, kind });
    toast(e.periodFinal ? `연구기간(최종) ${e.periodFinal} 반영 / 기한 재계산` : e.pi ? `연구책임자 ${e.pi} 반영` : `${seq}회차 변경 기록 추가`);
  };

  return (
    <Drawer
      open
      title={`변경 기록 추가 (${seq}회차)`}
      onClose={onClose}
      footer={<><Button onClick={onClose}>취소</Button><Button variant="primary" onClick={save}>저장</Button></>}
    >
      <div className={s.form}>
        {(['심의', '통보'] as ChangeKind[]).map((k) => (
          <fieldset key={k} className={s.group}>
            <legend>{k} 대상 <span className={s.muted}>{CHANGE_FORMS[k]}</span></legend>
            {CHANGE_ITEMS.filter((i) => i.kind === k).map((i) => (
              <label key={i.key} className={s.check}>
                <input type="checkbox" checked={c.items.includes(i.key)} onChange={() => toggle(i.key)} /> {i.label}
              </label>
            ))}
          </fieldset>
        ))}
        <Field label="구분" auto hint={kind ? `${CHANGE_FORMS[kind]} / 제22조` : '항목 선택 시 자동 지정'}>
          <TextInput readOnly value={kind || ''} placeholder="항목 선택 시 자동" />
        </Field>
        <Field label="변경 전" hint={c.items.includes('period') ? '현재 연구기간 자동 입력' : c.items.includes('pi') ? '현재 연구책임자 자동 입력' : undefined}>
          {c.items.includes('period')
            ? <AutoField kind="period" value={c.before} onValue={set('before')} />
            : <TextInput value={c.before} onChange={(e) => set('before')(e.target.value)} placeholder="(작성 필요)" />}
        </Field>
        <Field label="변경 후" hint={c.items.includes('period') ? '저장 시 연구기간(최종)·종료일 갱신 → 기한 재계산' : c.items.includes('pi') ? '심의 승인·조건부 승인이면 저장 시 연구책임자 갱신' : undefined}>
          {c.items.includes('period')
            ? <AutoField kind="period" value={c.after} onValue={set('after')} />
            : <TextInput value={c.after} onChange={(e) => set('after')(e.target.value)} placeholder="(작성 필요)" />}
        </Field>
        {kind === '통보' && (
          <>
            <Field label="통보일"><AutoField kind="date" value={c.date} onValue={set('date')} /></Field>
            <Field label="통보 공문번호"><AutoField kind="doc" value={c.noticeDocNo} onValue={set('noticeDocNo')} /></Field>
          </>
        )}
        {kind === '심의' && (
          <>
            <Field label="신청 공문번호"><AutoField kind="doc" value={c.requestDocNo} onValue={set('requestDocNo')} /></Field>
            <Field label="심의 결과"><Select options={[...REVIEW_RESULTS]} value={c.reviewResult} onChange={(e) => set('reviewResult')(e.target.value)} /></Field>
            <Field label="심의승인번호" hint="YYMM-NN 형식"><TextInput value={c.reviewNo} onChange={(e) => set('reviewNo')(e.target.value)} placeholder="(작성 필요) 예: 2604-02" /></Field>
            <Field label="결과 통지 공문번호"><AutoField kind="doc" value={c.resultDocNo} onValue={set('resultDocNo')} /></Field>
          </>
        )}
        <Field label="비고"><TextArea value={c.note} onChange={(e) => set('note')(e.target.value)} placeholder="(작성 필요)" /></Field>
      </div>
    </Drawer>
  );
}
