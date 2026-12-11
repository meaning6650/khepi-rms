import { useState } from 'react';
import s from './Changes.module.css';
import { AutoField, ui, useToast } from '../components';
import {
  CHANGE_FORM_TEXT, CHANGE_ITEMS, REVIEW_RESULTS, changeEffect, changeStatusOf, emptyChange, itemLabel, kindOf, summarizeChanges,
  type ChangeEffect, type ChangeItemKey, type ChangeRecord, type ChangeStatus,
} from '../domain/changes';
import { formatDateTime, formatPeriod, parsePeriod } from '../domain/fields';
import { useAuth } from '../app/auth';

type Summary = { pi: string; org: string; periodInitial: string; periodFinal: string; endDate: string; dues: string[] };

type Props = {
  summary: Summary;
  changes: ChangeRecord[];
  changeStatus?: string;
  onAdd: (c: ChangeRecord, effect: ChangeEffect) => void;
  onRemove: (index: number) => void;
  onStatus: (st: ChangeStatus) => void;
};

/**
 * 변경 이력 탭 — 시안 08 "연구과제 변경 기록 체험" 기준 (projects.changes, 제22조)
 * 과제 요약(연구책임자·연구기간·주요 기한, 저장 시 갱신 값 강조) → 요약 카드 4개 → 회차 카드 → 변경 추가 입력 카드
 */
export function ChangesTab({ summary, changes, changeStatus, onAdd, onRemove, onStatus }: Props) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [hit, setHit] = useState({ pi: false, period: false });
  const sum = summarizeChanges(changes);
  const status = changeStatusOf(changes, changeStatus);

  return (
    <div className={s.wrap}>
      {/* 과제 요약 */}
      <section className={s.card}>
        <div className={s.info}>
          <div><span className={s.lbl}>연구책임자</span><span className={`${s.val} ${hit.pi ? s.hit : ''}`}>{summary.pi}</span></div>
          <div><span className={s.lbl}>연구기관</span><span className={s.val}>{summary.org}</span></div>
          <div><span className={s.lbl}>연구기간(최초)</span><span className={`${s.val} ${s.num}`}>{summary.periodInitial || '-'}</span></div>
          <div><span className={s.lbl}>연구기간(최종)</span><span className={`${s.val} ${s.num} ${s.strong} ${hit.period ? s.hit : ''}`}>{summary.periodFinal || '-'}</span></div>
        </div>
        <div className={s.dues}>
          <span className={s.duesHead}>주요 기한</span>
          {summary.dues.length ? summary.dues.map((d) => <span key={d} className={s.num}>{d}</span>) : <span>-</span>}
          <span className={s.muted}>{summary.endDate ? `연구종료일 ${summary.endDate} 기준 자동 계산` : '연구종료일 미입력'}</span>
        </div>
      </section>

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
          {!open && <button className={s.btnPri} type="button" onClick={() => { setOpen(true); setMsg(''); }}>+ 변경 추가</button>}
        </div>

        {msg && <div className={s.toast} role="status">{msg}</div>}

        {changes.length === 0 && !open && (
          <div className={s.empty}>
            <span>변경 기록 없음 / 상태</span>
            <span className={`${s.chip} ${status === '해당없음' ? s.chipNa : s.chipNone}`}>{status === '해당없음' ? '해당없음(변경 없음 확인)' : '미입력'}</span>
            <span className={s.grow} />
            {status === '미입력'
              ? <button className={s.btn} type="button" onClick={() => onStatus('해당없음')}>변경 없음 확인</button>
              : <button className={s.btn} type="button" onClick={() => onStatus('미입력')}>미입력으로 되돌리기</button>}
          </div>
        )}

        {changes.map((c, i) => (
          <RoundCard key={`${c.seq}-${i}`} c={c} n={i + 1} onRemove={() => { onRemove(i); setMsg(`${i + 1}회 변경 기록 삭제`); }} />
        ))}

        {open && (
          <AddCard
            n={changes.length + 1}
            current={{ period: summary.periodFinal, pi: summary.pi }}
            onCancel={() => setOpen(false)}
            onSave={(c) => {
              const e = changeEffect(c);
              const msgs = [`${changes.length + 1}회 변경 저장`];
              if (c.items.includes('period')) msgs.push(e.periodFinal ? `연구기간(최종) ${e.periodFinal} 반영 → 기한 재계산` : '변경 후 기간 형식 확인 필요 → 연구기간 미반영');
              if (e.pi) msgs.push(`연구책임자 ${e.pi} 반영`);
              onAdd(c, e);
              setHit({ pi: !!e.pi, period: !!e.periodFinal });
              setMsg(msgs.join(' / '));
              setOpen(false);
            }}
          />
        )}
      </section>

      <div className={s.guide}>
        입력 순서 / ① + 변경 추가 → ② 변경 항목 체크(연구기간 변경 체크 시 변경 전 자동 입력) → ③ 변경 후 입력(예: 2025040720260228) →
        ④ 공문번호 입력(예: 건강증진연구소-1450 20261010) → ⑤ 저장 → 위쪽 연구기간(최종)·주요 기한 자동 갱신 / 심의 항목 체크 시 구분 "심의"로 전환
      </div>
    </div>
  );
}

/** 회차 카드 */
function RoundCard({ c, n, onRemove }: { c: ChangeRecord; n: number; onRemove: () => void }) {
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
          <button className={s.del} type="button" onClick={onRemove}>삭제</button>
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
function AddCard({ n, current, onCancel, onSave }: {
  n: number; current: { period: string; pi: string }; onCancel: () => void; onSave: (c: ChangeRecord) => void;
}) {
  const toast = useToast();
  const email = useAuth().user?.email?.toLowerCase() ?? '';
  const [f, setF] = useState<ChangeRecord>({ ...emptyChange(n), reviewResult: '승인' });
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
      ...(isSim ? { date: '', noticeDocNo: '' } : { requestDocNo: '', reviewResult: '', reviewNo: '', resultDocNo: '' }),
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
      <div className={s.addHead}><span className={s.addTitle}>변경 {n}회 추가</span><span className={s.muted13}>변경 항목 선택 / 구분 자동 지정</span></div>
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

