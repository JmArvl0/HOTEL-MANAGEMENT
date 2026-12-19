"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, LockKeyhole } from "lucide-react";
import styles from "./password-options.module.css";

export function PasswordOptions({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.options}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <LockKeyhole size={18} aria-hidden="true" />
        Password options
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open}>{open && children}</div>
    </div>
  );
}
