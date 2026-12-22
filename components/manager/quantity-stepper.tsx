import { Minus, Plus } from "lucide-react";
import type { KeyboardEvent, Ref } from "react";
import { parseQuantity } from "@/lib/supplies";

/** A number field with one-tap steps. `from` is where stepping starts while the field is empty. */
export function QuantityStepper({ label, value, onChange, from = 0, max, step = 0.01, disabled, invalid, describedBy, inputRef, onEnter }: {
  label: string; value: string; onChange: (value: string) => void; from?: number; max?: number; step?: number;
  disabled?: boolean; invalid?: boolean; describedBy?: string; inputRef?: Ref<HTMLInputElement>; onEnter?: () => void;
}) {
  const now = value === "" ? from : parseQuantity(value) ?? from;
  const move = (by: number) => onChange(String(Number(Math.min(max ?? Infinity, Math.max(0, now + by)).toFixed(2))));
  return <div className="hp-qty">
    <button type="button" aria-label={`${label}: one fewer`} disabled={disabled || now <= 0} onClick={() => move(-1)}><Minus size={18} aria-hidden /></button>
    <input ref={inputRef} type="number" inputMode={step === 1 ? "numeric" : "decimal"} min={0} max={max} step={step} aria-label={label} value={value} disabled={disabled}
      aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={event => onChange(event.target.value)}
      onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter" && onEnter) { event.preventDefault(); onEnter(); } }} />
    <button type="button" aria-label={`${label}: one more`} disabled={disabled || (max !== undefined && now >= max)} onClick={() => move(1)}><Plus size={18} aria-hidden /></button>
  </div>;
}
