"use client";

import { useState } from "react";
import { AccountIndex } from "@/components/account/account-index";
import { Modal } from "./Modal";

export function SettingsDialog({ isOpen, onClose, user }: {
  isOpen: boolean;
  onClose: () => void;
  user: { name?: string | null; role: string };
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="My settings" className="index-dialog"
      size="lg" closeOnEscape={!busy} closeOnOverlayClick={!busy} showCloseButton={!busy}>
      <AccountIndex name={user.name ?? ""} role={user.role} onBusyChange={setBusy} />
    </Modal>
  );
}
