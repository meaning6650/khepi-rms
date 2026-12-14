/**
 * 과제 항목 즉시 저장 입력칸 (5단계)
 * - 입력칸에서 벗어나거나(글·날짜·공문번호) 고르면(드롭다운) 바로 저장 + 수정 이력 기록
 * - 저장 실패 시 원래 값으로 되돌리고 안내
 * - 열람자는 읽기 전용
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AutoField, Select, TextArea, TextInput, ui, OX_OPTIONS } from '../components';
import { formatMoney, parseMoney, type EntryKind } from '../domain/fields';
import { getPath, show, type FieldUpdate, type ProjectDoc } from '../data/store';

type Ctx = { p: ProjectDoc; canEdit: boolean; save: (updates: FieldUpdate[]) => Promise<boolean> };
const EditCtx = createContext<Ctx | null>(null);

export function EditProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <EditCtx.Provider value={value}>{children}</EditCtx.Provider>;
}

export function useEdit(): Ctx {
  const c = useContext(EditCtx);
  if (!c) throw new Error('EditProvider 없음');
  return c;
}

/** 문서 값 ↔ 입력 중 값 (입력 중에는 다른 사용자의 변경으로 덮어쓰지 않음) */
function useDraft(path: string, fmt: (v: unknown) => string = show) {
  const { p } = useEdit();
  const docVal = fmt(getPath(p, path));
  const [v, setV] = useState(docVal);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setV(docVal); }, [docVal]);
  return { v, setV, docVal, editing };
}

type Extra = (v: string) => FieldUpdate[];

/** 날짜·기간·연월·공문번호 (자동 정리 후 저장) */
export function EAuto({ path, label, kind, validate = true, extra, placeholder }: {
  path: string; label: string; kind: EntryKind; validate?: boolean; extra?: Extra; placeholder?: string;
}) {
  const { canEdit, save } = useEdit();
  const { v, setV, docVal, editing } = useDraft(path);
  return (
    <AutoField
      kind={kind} value={v} validate={validate} placeholder={placeholder} readOnly={!canEdit} aria-label={label}
      onFocus={() => { editing.current = true; }}
      onValue={setV}
      onCommit={async (val) => {
        editing.current = false;
        if (!canEdit || val === docVal) return;
        const ok = await save([{ path, value: val, label }, ...(extra?.(val) ?? [])]);
        if (!ok) setV(docVal);
      }}
    />
  );
}

/** 글 입력 (한 줄·여러 줄) */
export function EText({ path, label, multiline, placeholder = '(작성 필요)', extra }: {
  path: string; label: string; multiline?: boolean; placeholder?: string; extra?: Extra;
}) {
  const { canEdit, save } = useEdit();
  const { v, setV, docVal, editing } = useDraft(path);
  const commit = async () => {
    editing.current = false;
    const val = v.trim();
    if (!canEdit || val === docVal) return;
    const ok = await save([{ path, value: val, label }, ...(extra?.(val) ?? [])]);
    if (!ok) setV(docVal);
  };
  const common = {
    value: v, readOnly: !canEdit, placeholder, 'aria-label': label,
    onFocus: () => { editing.current = true; },
    onBlur: () => void commit(),
  };
  return multiline
    ? <TextArea {...common} onChange={(e) => setV(e.target.value)} />
    : <TextInput {...common} onChange={(e) => setV(e.target.value)} />;
}

/** 금액 (숫자만 저장, 화면에 쉼표) */
export function EMoney({ path, label }: { path: string; label: string }) {
  const { canEdit, save } = useEdit();
  const fmt = (x: unknown) => (typeof x === 'number' ? formatMoney(x) : show(x));
  const { v, setV, docVal, editing } = useDraft(path, fmt);
  return (
    <TextInput
      inputMode="numeric" value={v} readOnly={!canEdit} placeholder="(작성 필요) 예: 50000000" aria-label={label}
      onFocus={() => { editing.current = true; }}
      onChange={(e) => setV(e.target.value)}
      onBlur={async () => {
        editing.current = false;
        const n = parseMoney(v);
        const shown = n === null ? v.trim() : formatMoney(n);
        setV(shown);
        if (!canEdit || shown === docVal) return;
        const ok = await save([{ path, value: n ?? v.trim(), label }]);
        if (!ok) setV(docVal);
      }}
    />
  );
}

/** 드롭다운 (현재 값이 보기에 없으면 원문 그대로 보기에 추가) */
export function ESelect({ path, label, options, extra }: { path: string; label: string; options: readonly string[]; extra?: Extra }) {
  const { canEdit, save } = useEdit();
  const { v, setV, docVal } = useDraft(path);
  const opts = v && !options.includes(v) ? [...options, v] : options;
  return (
    <Select
      options={opts} value={v} disabled={!canEdit} aria-label={label}
      onChange={async (e) => {
        const val = e.target.value;
        setV(val);
        if (val === docVal) return;
        const ok = await save([{ path, value: val, label }, ...(extra?.(val) ?? [])]);
        if (!ok) setV(docVal);
      }}
    />
  );
}

export const EOX = (props: { path: string; label: string; extra?: Extra }) => <ESelect {...props} options={OX_OPTIONS} />;

/** (작성 필요) 안내 */
export const Need = ({ children }: { children: ReactNode }) => <div className={ui.fieldNeed}>{children}</div>;
