"use client";

import { createContext, useContext, useEffect } from "react";

export type EditState = { dirty: boolean; busy: boolean; name?: string };
export const AccountEdits = createContext<{
  report: (state: EditState) => void;
  onContact: (event: { preventDefault: () => void }) => void;
} | null>(null);

// Report only flags, never password or verification-code values.
export function useAccountEdits(dirty: boolean, busy: boolean, name?: string) {
  const context = useContext(AccountEdits);
  const report = context?.report;
  useEffect(() => {
    report?.({ dirty, busy, name });
    return () => report?.({ dirty: false, busy: false });
  }, [report, dirty, busy, name]);
  return context?.onContact;
}
