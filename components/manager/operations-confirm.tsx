"use client";
import type { ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import "./staff-task-dialog.css";

export function OperationsConfirm({ title, action, cancel, confirm, aside, children }: {
  title: string; action: string; cancel: () => void; confirm: () => void; aside?: ReactNode; children: ReactNode;
}) {
  return <Modal isOpen className="staff-task-dialog" title={title} onClose={cancel} closeOnOverlayClick={false} aside={aside}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-secondary" onClick={cancel}>Back</button>
      <button type="button" className="btn btn-primary" onClick={confirm}>{action}</button>
    </div>}>
    <div className="modal-stack">{children}</div>
  </Modal>;
}
