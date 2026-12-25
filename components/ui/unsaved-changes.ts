import { useEffect } from "react";

const holders = new Set<symbol>();

/** True while a page on screen has edits that were not saved. */
export const hasUnsavedChanges = () => holders.size > 0;

/** Marks the page as having unsaved edits. The browser asks before closing; dashboards ask before changing page. */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const holder = Symbol();
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    holders.add(holder);
    window.addEventListener("beforeunload", warn);
    return () => { holders.delete(holder); window.removeEventListener("beforeunload", warn); };
  }, [dirty]);
}

export const leaveQuestion = {
  title: "Leave without saving?", message: "Your changes on this page have not been saved. They will be lost if you leave.",
  confirmText: "Leave page", cancelText: "Keep editing",
};
