"use client";

import { useSyncExternalStore } from "react";
import { Search } from "lucide-react";

const never = () => () => {};
const onApple = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** The staff top bar search button. It names the shortcut that works on this computer. */
export function HeaderSearch({ onOpen }: { onOpen: () => void }) {
  const apple = useSyncExternalStore(never, onApple, () => false);
  const hint = `Search or jump to (${apple ? "Command" : "Ctrl"} K)`;
  return <button type="button" className="saas-header-search-btn" onClick={onOpen} aria-label={hint} title={hint}>
    <Search size={14} aria-hidden="true" /><span>Search...</span><kbd className="saas-kbd">{apple ? "⌘ K" : "Ctrl K"}</kbd>
  </button>;
}
