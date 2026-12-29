import { useId, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Trash2, type LucideIcon } from "lucide-react";
import { Modal, ModalCloseButton, ConfirmDialog } from "@/components/ui/Modal";
import type { WebsiteContent } from "@/lib/website-content";

export type ChangeDraft = (edit: (next: WebsiteContent) => void) => void;
export const sectionLabels = {
  introduction: "Hotel introduction", gallery: "Photo gallery", amenities: "Amenities & dining",
  nearby: "Nearby places", faq: "Guest questions",
};

export function Field({ label, value, change, rows, type = "text", maxLength, required = true, hint, error, placeholder, path }: {
  label: string; value: string | number; change: (value: string) => void; rows?: number;
  type?: string; maxLength?: number; required?: boolean; hint?: string; error?: string;
  placeholder?: string; path?: string;
}) {
  const id = useId();
  const props = { value, placeholder, required, "aria-labelledby":id, "aria-invalid":!!error,
    "aria-describedby":hint || error ? id + "-hint" : undefined };
  return <label className="hst-field" data-path={path} data-field={label}>
    <span id={id}>{label}</span>
    {rows
      ? <textarea {...props} rows={rows} maxLength={maxLength ?? 1000} onChange={e => change(e.target.value)}/>
      : <input {...props} type={type} maxLength={maxLength ?? 150} onChange={e => change(e.target.value)}
          {...(type === "number" ? { min:0, max:100000, step:0.01 } : {})}/>}
    {(hint || error) && <small id={id + "-hint"} className={error ? "hst-error" : ""}>{error || hint}</small>}
  </label>;
}

export function Switch({ label, checked, change, hint, check = false }: {
  label: string; checked: boolean; change: (value: boolean) => void; hint?: string; check?: boolean;
}) {
  const id = useId();
  return <label className="hst-switch" data-check={check}>
    <span>{label}{hint && <small id={id}>{hint}</small>}</span>
    <input type="checkbox" role={check ? undefined : "switch"} aria-label={label}
      aria-describedby={hint ? id : undefined} checked={checked} onChange={e => change(e.target.checked)}/>
  </label>;
}

export function Fold({ title, icon:Icon, children, open }: {
  title: string; icon: LucideIcon; children: ReactNode; open?: boolean;
}) {
  return <details className="hst-fold" open={open}>
    <summary><Icon size={17}/>{title}<ChevronDown size={16}/></summary>
    <div className="hst-stack">{children}</div>
  </details>;
}

export function EditDialog({ title, children, changed, apply, action = "Apply changes", invalid, remove, removeText }: {
  title: string; children: ReactNode; changed: boolean; apply: (save: boolean) => void;
  action?: string; invalid?: boolean; remove?: () => void; removeText?: string;
}) {
  const [ask, setAsk] = useState(false);
  const id = useId();
  return <Modal isOpen className="hst-modal" title={title} onClose={() => apply(false)} unsaved={changed}
    footer={<>
      {remove && <button type="button" className="btn btn-soft hst-remove" aria-label={removeText}
        title={removeText} onClick={() => setAsk(true)}><Trash2 size={17}/></button>}
      <ModalCloseButton>Cancel</ModalCloseButton>
      <button type="submit" className="btn btn-accent" form={id} disabled={invalid}>{action}</button>
    </>}>
    <form className="hst-stack" id={id} onSubmit={event => {
      event.preventDefault();
      if (!invalid) apply(true);
    }}>
      {children}
    </form>
    {remove && ask && <ConfirmDialog isOpen title={removeText + "?"} variant="danger"
      message="This removes the item from your draft. The public site stays the same until you publish."
      confirmText="Remove" onConfirm={remove} onClose={() => setAsk(false)}/>}
  </Modal>;
}

export function Reorder({ name, index, count, move }: {
  name: string; index: number; count: number; move: (to: number) => void;
}) {
  return <div className="hst-move">{[-1, 1].map(step => {
    const Icon = step === 1 ? ArrowDown : ArrowUp;
    const label = "Move " + name + (step === 1 ? " down" : " up");
    return <button key={step} type="button" disabled={index + step < 0 || index + step >= count}
      title={label} aria-label={label} onClick={() => move(index + step)}><Icon size={17}/></button>;
  })}</div>;
}
