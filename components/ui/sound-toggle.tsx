"use client";
// Shared notification-sound toggle. Menu-item variant for account-menu
// popovers; row variant for settings surfaces. Default ON (unmuted).
import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { isSoundEnabled, setSoundEnabled } from "@/lib/notification-sound";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("haven-sound-change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("haven-sound-change", onChange);
  };
}

export function useNotificationSound() {
  const enabled = useSyncExternalStore(subscribe, isSoundEnabled, () => true);
  return [enabled, (next: boolean) => {
    setSoundEnabled(next);
    window.dispatchEvent(new Event("haven-sound-change"));
  }] as const;
}

export function SoundToggleMenuItem({ onToggle }: { onToggle?: () => void }) {
  const [enabled, setEnabled] = useNotificationSound();
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={enabled}
      aria-label={`Notification sound ${enabled ? "on" : "off"}`}
      onClick={() => {
        setEnabled(!enabled);
        onToggle?.();
      }}
    >
      {enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
      Sound {enabled ? "On" : "Off"}
    </button>
  );
}

export function SoundToggleRow() {
  const [enabled, setEnabled] = useNotificationSound();
  return (
    <div className="index-preference">
      <span className="index-symbol">{enabled ? <Volume2 size={20} aria-hidden /> : <VolumeX size={20} aria-hidden />}</span>
      <div><b>Notification sound</b><small>{enabled ? "On" : "Off"}</small></div>
      <button
        type="button"
        className="index-switch"
        role="switch"
        aria-checked={enabled}
        aria-label={`Notification sound ${enabled ? "on" : "off"}`}
        onClick={() => setEnabled(!enabled)}
      >
        <span />
      </button>
    </div>
  );
}
