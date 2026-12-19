import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Minus, Plus } from "lucide-react";

export function RequestQuantity({ label, value, onChange }: {
  label: string; value: number; onChange: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const root = trigger.current?.parentElement;
    const dismiss = (event: PointerEvent) => {
      if (!root?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return <div className="request-quantity" onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={label + " quantity, " + value} onClick={event => { event.currentTarget.focus(); setOpen(!open); }}>
      Qty {value} <ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div id={id} role="group" aria-label={label + " quantity"} className="quantity-popover">
      <button type="button" aria-label="Decrease quantity" aria-disabled={value <= 1} onClick={() => { if (value > 1) onChange(value - 1); }}><Minus size={16} /></button>
      <output>{value}</output>
      <button type="button" aria-label="Increase quantity" onClick={() => onChange(value + 1)}><Plus size={16} /></button>
      <button type="button" onClick={close}>Done</button>
    </div>}
  </div>;
}
