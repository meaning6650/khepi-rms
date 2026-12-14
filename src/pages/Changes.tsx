import { useState } from 'react';
import s from './Changes.module.css';
import { AutoField, ui, useToast } from '../components';
import {
  CHANGE_FORM_TEXT, CHANGE_ITEMS, REVIEW_RESULTS, changeEffect, changeStatusOf, emptyChange, itemLabel, kindOf, summarizeChanges,
  type ChangeEffect, type ChangeItemKey, type ChangeRecord, type ChangeStatus,
} from '../domain/changes';
import { formatDateTime, formatPeriod, parsePeriod } from '../domain/fields';
import { useAuth } from '../app/auth';

type Props = {
  changes: ChangeRecord[];
  changeStatus?: string;
  current: { period: string; pi: string };
  isAdmin: boolean;
  /** 편집 권한 (열람자는 읽기만) */
  canEdit: boolean;
  /** index = null → 추가, 숫자 → 해당 회차 수정 / 저장 성공 여부 반환 (실패 안내는 상위에서) */
  onSave: (index: number | null, c: ChangeRecord, effect: ChangeEffect) => Promise<boolean>;
  onRemove: (index: number) => Promise<boolean>;
  onStatus: (st: ChangeStatus) => Promise<boolean>;
};

/**
 * 변경 이력 탭 — 시안 08 "연구과제 변경 기록 체험" 기준 (projects.changes, 제22조)
 * 요약 카드 4개 → 회차 카드([수정]·[삭제: 관리자]) → 변경 추가·수정 입력 카드
 * 저장으로 바뀐 연구책임자·연구기간·기한 강조는 상단 과제 머리 카드에 표시 (2026.12.11.)
 */
export function ChangesTab({ changes, changeStatus, current, isAdmin, canEdit, onSave, onRemove, onStatus }: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const sum = summarizeChanges(changes);
  const status = changeStatusOf(changes, changeStatus);

  const save = (index: number | null) => async (c: ChangeRecord) => {
    const e = changeEffect(c);
    const n = index === null ? changes.length + 1 : index + 1;
    const msgs = [index === null ? `${n}회 변경 저장` : `${n}회 변경 수정`];
    if (c.items.includes('period')) msgs.push(e.periodFinal ? `연구기간(최종) ${e.periodFinal} 반영 → 기한 재계산` : '변경 후 기간 형식 확인 필요 → 연구기간 미반영');
    if (e.pi) msgs.push(`연구책임자 ${e.pi} 반영`);
    if (!(await onSave(index, c, e))) return; // 실패 시 입력 카드 유지
    setMsg(msgs.join(' / '));
    setOpen(false);
    setEditing(null);
  };

  return (
    <div className={s.wrap}>
      {/* 요약 카드 */}
      <div className={s.cards}>
        <div className={s.sum}><span className={s.lbl}>변경 전체</span><span className={s.sumNum}>{sum.total}건</span></div>
        <div className={s.sum}><span className={s.lbl}>심의</span><span className={s.sumNum} style={{ color: 'var(--green-dark)' }}>{sum.review}건</span></div>
        <div className={s.sum}><span className={s.lbl}>통보</span><span className={s.sumNum} style={{ color: 'var(--orange-text)' }}>{sum.notice}건</span></div>
        <div className={s.sum}><span className={s.lbl}>공문번호 미입력</span><span className={s.sumNum} style={{ color: sum.missingDoc ? 'var(--red-text)' : undefined }}>{sum.missingDoc}건</span></div>
      </div>

      {/* 변경 기록 */}
      <section className={`${s.card} ${s.list}`}>
        <div className={s.listHead}>
          <h2 className={s.h2}>연구과제 변경 기록</h2>
          <span className={s.help}>심의: 위원회 심의 후 결과 통지 / 통보: 총괄책임자 승인 후 위원회 통보 (제22조)</span>
          <span className={s.grow} />
          {canEdit && !open && editing === null && <button className={s.btnPri} type="button" onClick={() => { setOpen(true); setMsg(''); }}>+ 변경 추가</button>}
        </div>

        {msg && <div className={s.toast} role="status">{msg}</div>}

        {changes.length === 0 && !open && (
          <div className={s.empty}>
            <span>변경 기록 없음 / 상태</span>
            <span className={`${s.chip} ${status === '해당없음' ? s.chipNa : s.chipNone}`}>{status === '해당없음' ? '해당없음(변경 없음 확인)' : '미입력'}</span>
            <span className={s.grow} />
            {canEdit && (status === '미입력'
              ? <button className={s.btn} type="button" onClick={() => void onStatus('해당없음')}>변경 없음 확인</button>
              : <button className={s.btn} type="button" onClick={() => void onStatus('미입력')}>미입력으로 되돌리기</button>)}
          </div>
        )}

        {changes.map((c, i) => (editing === i ? (
          <AddCard key={`edit-${i}`} n={i + 1} initial={c} current={current} onCancel={() => setEditing(null)} onSave={save(i)} />
        ) : (
          <RoundCard
            key={`${c.seq}-${i}`} c={c} n={i + 1} isAdmin={isAdmin}
            onEdit={canEdit && editing === null && !open ? () => { setEditing(i); setMsg(''); } : undefined}
            onRemove={async () => { if (await onRemove(i)) setMsg(`${i + 1}회 변경 기록 삭제`); }}
          />
        )))}

        {open && <AddCard n={changes.length + 1} current={current} onCancel={() => setOpen(false)} onSave={save(null)} />}
      </section>

      <div className={s.guide}>
        입력 순서 / ① + 변경 추가(또는 회차 [수정]) → ② 변경 항목 체크(연구기간 변경 체크 시 변경 전 자동 입력) → ③ 변경 후 입력(예: 2025040720260228) →
        ④ 공문번호 입력(예: 건강증진연구소-1450 20261010) → ⑤ 저장 → 위쪽 과제 머리 카드의 연구기간·주요 기한 자동 갱신(노란 강조) / 심의 항목 체크 시 구분 "심의"로 전환
      </div>
    </div>
  );
}

/** 회차 카드 */
function RoundCard({ c, n, isAdmin, onEdit, onRemove }: { c: ChangeRecord; n: number; isAdmin: boolean; onEdit?: () => void; onRemove: () => void }) {
  const sim = c.kind === '심의';
  const need = (v: string) => (v ? (/^\S+-\d+$/.test(v) ? { val: `${v}  (시행일 필요)`, bad: true } : { val: v, bad: false }) : { val: '(작성 필요)', bad: true });
  const docs = sim
    ? [
        { label: '신청 공문번호', ...need(c.requestDocNo) },
        { label: '심의 결과', val: (c.reviewResult || '(작성 필요)') + (c.reviewNo ? ` / ${c.reviewNo}` : ''), bad: !c.reviewResult },
        { label: '결과 통지 공문번호', ...need(c.resultDocNo) },
      ]
    : [
        { label: '통보일', ...need(c.date) },
        { label: '통보 공문번호', ...need(c.noticeDocNo) },
      ];
  const barClass = sim ? s.barSim : c.kind === '통보' ? s.barTon : s.barNone;
  return (
    <article className={s.round}>
      <div className={`${s.bar} ${barClass}`}><span>변경</span><b className={s.num}>{n}</b><span>회</span></div>
      <div className={s.roundBody}>
        <div className={s.roundHead}>
          <span className={`${s.chip} ${s.kindChip} ${sim ? s.chipSim : c.kind === '통보' ? s.chipTon : s.chipNone}`}>{c.kind || '미지정'}</span>
          <span className={s.items}>{c.items.length ? c.items.map(itemLabel).join(', ') : <span className={s.needText}>변경 항목 미기재 / 확인 필요</span>}</span>
          <span className={s.grow} />
          <span className={s.muted}>{c.kind ? CHANGE_FORM_TEXT[c.kind] : '구분 미지정'}</span>
          <button className={s.btnSm} type="button" onClick={onEdit} disabled={!onEdit}>수정</button>
          {isAdmin
            ? <button className={s.del} type="button" onClick={() => { if (window.confirm(`${n}회 변경 기록을 삭제할까요?`)) onRemove(); }}>삭제</button>
            : <span className={s.tip} title="삭제는 관리자만 가능"><button className={s.del} type="button" disabled>삭제</button></span>}
        </div>
        <div className={s.ba}>
          <div><span className={s.lbl}>변경 전</span><span className={s.num}>{c.before || '-'}</span></div>
          <div><span className={s.lbl}>변경 후</span><span className={`${s.num} ${s.strong}`}>{c.after || '-'}</span></div>
        </div>
        <div className={s.docs}>
          {docs.map((d) => (
            <div key={d.label} className={s.docRow}><span className={s.docLabel}>{d.label}</span><span className={`${s.num} ${d.bad ? s.needText : ''}`}>{d.val}</span></div>
          ))}
        </div>
        {c.note && <div className={s.note}>비고 {c.note}</div>}
      </div>
    </article>
  );
}

/** 변경 추가 입력 카드 */
function AddCard({ n, initial, current, onCancel, onSave }: {
  n: number; initial?: ChangeRecord; current: { period: string; pi: string }; onCancel: () => void; onSave: (c: ChangeRecord) => void;
}) {
  const toast = useToast();
  const email = useAuth().user?.email?.toLowerCase() ?? '';
  const [f, setF] = useState<ChangeRecord>(initial ? { ...initial, reviewResult: initial.reviewResult || '승인' } : { ...emptyChange(n), reviewResult: '승인' });
  const [err, setErr] = useState('');
  const set = <K extends keyof ChangeRecord>(k: K) => (v: ChangeRecord[K]) => { setErr(''); setF((p) => ({ ...p, [k]: v })); };
  const kind = kindOf(f.items);
  const isSim = kind === '심의';

  const toggle = (k: ChangeItemKey) => setF((p) => {
    const on = p.items.includes(k);
    const items = on ? p.items.filter((x) => x !== k) : [...p.items, k];
    const nf = { ...p, items };
    if (!on && k === 'period' && !p.before) nf.before = current.period;
    if (!on && k === 'pi' && !p.before) nf.before = current.pi;
    return nf;
  });

  /** 변경 전·후: 기간으로 읽히면 표준 형식으로 정리 (그 밖의 내용은 그대로) */
  const blurPeriod = (k: 'before' | 'after') => () => {
    const p = parsePeriod(f[k]);
    if (p && formatPeriod(p) !== f[k]) { set(k)(formatPeriod(p)); toast(`${formatPeriod(p)}로 입력`); }
  };

  const save = () => {
    if (!f.items.length) { setErr('변경 항목 1개 이상 선택 필요'); return; }
    const p = parsePeriod(f.after);
    const bp = parsePeriod(f.before);
    onSave({
      ...f, kind,
      after: p ? formatPeriod(p) : f.after, before: bp ? formatPeriod(bp) : f.before,
      // 새 기록만 다른 구분 칸 비움 (수정 시 이관 공문번호 등 기존 값 보존)
      ...(initial ? {} : isSim ? { date: '', noticeDocNo: '' } : { requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '' }),
      reviewResult: isSim ? f.reviewResult : (initial?.reviewResult && kindOf(initial.items) === '심의' ? initial.reviewResult : ''),
      by: email, at: formatDateTime(new Date()),
    });
  };

  const box = (it: (typeof CHANGE_ITEMS)[number]) => {
    const on = f.items.includes(it.key);
    return (
      <button key={it.key} className={s.ck} type="button" aria-pressed={on} onClick={() => toggle(it.key)}>
        <span className={`${s.box} ${on ? s.boxOn : ''}`}>{on ? '✓' : ''}</span>{it.label}
      </button>
    );
  };

  return (
    <article className={s.add}>
      <div className={s.addHead}><span className={s.addTitle}>변경 {n}회 {initial ? '수정' : '추가'}</span><span className={s.muted13}>{initial && !initial.items.length ? '이관 회차 / 변경 항목 선택 시 구분 자동 지정, 저장하면 확인 필요 해제' : '변경 항목 선택 / 구분 자동 지정'}</span></div>
      <div className={s.checks}>
        <div><span className={s.lbl}>심의 대상 (제22조 제1항)</span>{CHANGE_ITEMS.filter((i) => i.kind === '심의').map(box)}</div>
        <div><span className={s.lbl}>통보 대상 (제22조 제3항)</span>{CHANGE_ITEMS.filter((i) => i.kind === '통보').map(box)}</div>
      </div>
      <div className={s.kindRow}>
        <span className={s.lbl}>구분</span>
        <span className={`${s.chip} ${s.kindChip} ${isSim ? s.chipSim : kind === '통보' ? s.chipTon : s.chipNone}`}>{kind || '미지정'}</span>
        <span className={s.muted}>{!kind ? '변경 항목 선택 필요' : isSim ? '심의 대상 항목 포함 / 신청·결과 통지 공문 기록' : '통보 대상 항목만 선택 / 통보 공문 기록'}</span>
      </div>
      <div className={s.grid2}>
        <label className={s.fld}><span className={s.lbl}>변경 전</span><input className={ui.input} value={f.before} onChange={(e) => set('before')(e.target.value)} onBlur={blurPeriod('before')} /></label>
        <label className={s.fld}><span className={s.lbl}>변경 후</span><input className={ui.input} value={f.after} onChange={(e) => set('after')(e.target.value)} onBlur={blurPeriod('after')} placeholder={f.items.includes('period') ? '예: 2025040720260228' : '변경 후 내용'} /></label>
      </div>
      {!isSim && (
        <div className={s.grid2}>
          <div className={s.fld}><span className={s.lbl}>통보일</span><AutoField kind="date" value={f.date} onValue={set('date')} placeholder="(작성 필요) 예: 20260110" aria-label="통보일" /></div>
          <div className={s.fld}><span className={s.lbl}>통보 공문번호</span><AutoField kind="doc" value={f.noticeDocNo} onValue={set('noticeDocNo')} placeholder="(작성 필요) 예: 건강증진연구소-1450 20261010" aria-label="통보 공문번호" /></div>
        </div>
      )}
      {isSim && (
        <div className={s.grid2}>
          <div className={s.fld}><span className={s.lbl}>신청 공문번호</span><AutoField kind="doc" value={f.requestDocNo} onValue={set('requestDocNo')} placeholder="(작성 필요) 예: 건강정책부-955 20250804" aria-label="신청 공문번호" /></div>
          <label className={s.fld}><span className={s.lbl}>심의 결과</span>
            <select className={`${ui.input} ${ui.select}`} value={f.reviewResult} onChange={(e) => set('reviewResult')(e.target.value)}>
              {REVIEW_RESULTS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <label className={s.fld}><span className={s.lbl}>심의승인번호</span><input className={ui.input} value={f.reviewNo} onChange={(e) => set('reviewNo')(e.target.value)} placeholder="(작성 필요) 예: 2508-02" /></label>
          <div className={s.fld}><span className={s.lbl}>결과 통지 공문번호</span><AutoField kind="doc" value={f.resultDocNo} onValue={set('resultDocNo')} placeholder="(작성 필요) 예: 건강증진연구소-1012 20250825" aria-label="결과 통지 공문번호" /></div>
        </div>
      )}
      <label className={s.fld}><span className={s.lbl}>비고</span><input className={ui.input} value={f.note} onChange={(e) => set('note')(e.target.value)} placeholder="변경 사유 등" /></label>
      {err && <div className={s.err} role="alert">{err}</div>}
      <div className={s.addFoot}>
        <button className={s.btn} type="button" onClick={onCancel}>취소</button>
        <button className={s.btnPri} type="button" onClick={save}>저장</button>
      </div>
    </article>
  );
}

