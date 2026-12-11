import type { InputHTMLAttributes } from 'react';
import s from './ui.module.css';

/** (미사용) 날짜 입력은 AutoField kind="date" 사용 — 입력칸 벗어날 때 표준 형식 정리 */
export function DateInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" inputMode="numeric" className={s.input} placeholder="(작성 필요) 예: 20251010" {...props} />;
}
