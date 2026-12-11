import { useState, type InputHTMLAttributes } from 'react';
import s from './ui.module.css';
import { useToast } from './Toast';
import { normalizeEntry, PLACEHOLDER, type EntryKind } from '../domain/fields';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange'> & {
  kind: EntryKind;
  value: string;
  onValue: (v: string) => void;
  /** false: 형식 정리·경고 안 함 (외부 기관 문서 등 원문 그대로 인정한 칸) */
  validate?: boolean;
};

const PH: Record<EntryKind, string> = {
  date: PLACEHOLDER.date, period: PLACEHOLDER.period, ym: '(작성 필요) 예: 202612', doc: PLACEHOLDER.doc,
  dateOrPeriod: '(작성 필요) 예: 20261010 또는 20261010-20261014', birth: '(작성 필요) 예: 650506',
  term: '(작성 필요) 예: 20250101-20261231 또는 2025.01.~2026.12.',
};

/**
 * 날짜·기간·연월·공문번호 입력칸 — 입력칸에서 벗어날 때 표준 형식으로 정리
 * 정리되면 토스트 "2025.04.07.로 입력", 없는 날짜·시작일>종료일은 원문 유지 + 경고
 */
export function AutoField({ kind, value, onValue, placeholder, onBlur, validate = true, ...rest }: Props) {
  const toast = useToast();
  const [warn, setWarn] = useState('');
  return (
    <>
      <input
        type="text"
        className={`${s.input} ${warn ? s.inputWarn : ''}`}
        placeholder={placeholder ?? PH[kind]}
        value={value}
        onChange={(e) => { setWarn(''); onValue(e.target.value); }}
        onBlur={(e) => {
          if (!validate) { onBlur?.(e); return; }
          const r = normalizeEntry(kind, e.target.value);
          if (r.status === 'invalid') setWarn(r.message);
          else {
            setWarn('');
            if (r.status === 'ok' && r.changed) { onValue(r.value); toast(`${r.value}로 입력`); }
          }
          onBlur?.(e);
        }}
        aria-invalid={!!warn}
        {...rest}
      />
      {warn && <div className={s.fieldWarn} role="alert">{warn}</div>}
    </>
  );
}
