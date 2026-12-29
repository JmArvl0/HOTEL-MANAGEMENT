"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Check, CircleAlert, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ADMIN_ASSIGNABLE_ROLES, ROLE_CAPABILITIES } from "@/lib/admin";
import { accountState, roleName, type AccessScope, type Account, type OpenWork } from "@/lib/access";
import { copyText } from "@/lib/copy-text";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { useRecords } from "@/components/ui/use-records";
import "@/components/manager/staff-task-dialog.css";

export type AccessTask = { action: "create" } | {
  action: "role" | "metadata" | "recovery" | "status"; item: Account;
};
type Link = { recoveryUrl: string; expiresAt: string };

function OneTimeLink({ link }: { link: Link }) {
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  async function copy(button: HTMLElement) {
    const done = await copyText(link.recoveryUrl, button.parentElement);
    setCopied(done);
    setManual(!done);
  }
  return <div className="ax-form ax-link">
    <strong className="ax-impact"><KeyRound size={18} /> Expires {formatHotelDateTime(link.expiresAt)}</strong>
    <p>Share privately with the verified recipient. Closing this window hides the link permanently. A new link replaces it.</p>
    <button type="button" className="btn btn-secondary" onClick={event => void copy(event.currentTarget)}>{copied ? <Check size={16} /> : <Copy size={16} />}Copy link</button>
    <div role="status">{copied ? "Link copied." : manual ? "Clipboard unavailable. Select the link and copy it manually." : ""}</div>
    {manual && <label>One-time link<input readOnly value={link.recoveryUrl} onFocus={event => event.target.select()} /></label>}
  </div>;
}

/** Says what the person leaves behind, before their access changes. */
function LeftBehind({ id }: { id: string }) {
  const { data, failed, retry } = useRecords<OpenWork>("/api/admin/users/" + id + "/open-work", 0);
  if (failed) return <div className="ax-impact" role="alert"><CircleAlert size={18} />
    <span>Open work could not be checked. <button type="button" className="btn btn-secondary" onClick={retry}>Try again</button></span></div>;
  if (!data) return <div className="ax-impact" role="status"><ShieldCheck size={18} /><span>Checking for open work…</span></div>;
  const { drawerOpenedAt, dayClose, tasks } = data;
  if (!drawerOpenedAt && !dayClose && !tasks) return null;
  return <div className="ax-impact ax-left" role="status"><CircleAlert size={18} /><div><strong>Settle this first</strong>
    <ul>
      {drawerOpenedAt && <li>Their cash drawer is still open since {formatHotelDateTime(drawerOpenedAt)}. Have a Manager count and close it, or it stays open under their name.</li>}
      {tasks > 0 && <li>{tasks === 1 ? "1 unfinished task stays" : tasks + " unfinished tasks stay"} assigned to them. Have a Manager reassign {tasks === 1 ? "it" : "them"}.</li>}
      {dayClose && <li>They are the {dayClose === "main" ? "main" : "backup"} Manager for closing the day. Ask the Owner to choose another.</li>}
    </ul></div></div>;
}

export function AccessDialog({ task, scope, close, saved }: {
  task: AccessTask; scope: AccessScope; close: () => void; saved: (message: string, email?: string) => void;
}) {
  const { action } = task;
  const item = task.action === "create" ? null : task.item;
  const creating = action === "create";
  const converting = action === "role" && item?.role === "guest";
  const owner = scope === "owner";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState<Link>();
  const [requestId] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState("");
  const [role, setRole] = useState(creating && owner ? "admin" : "");
  const limiting = status === "inactive" || status === "suspended";
  const title = { create: owner ? "Create Admin" : "Create staff account", metadata: "Edit profile",
    role: converting ? "Convert guest to staff" : "Change role", recovery: "Issue one-time link",
    status: status === "suspended" ? "Suspend account" : status === "active" ? "Activate account" : status === "inactive" ? "Deactivate account" : "Change status" }[action];
  const impact = {
    create: "Sign-in starts disabled. Issue a setup link after creation.",
    metadata: "The sign-in email and role stay the same.",
    role: converting ? "Conversion creates an inactive staff account and a one-hour setup link. Only the Owner can carry booking history."
      : "The new role replaces existing permissions. The user will need to sign in again.",
    recovery: "Sign-in will be disabled until password setup. This replaces previous links and expires in one hour.",
    status: status === "active" ? "This restores access with the current role."
      : status ? "This blocks sign-in and ends the current session." : "A password is required before activation.",
  }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (action === "status" && !status || action === "role" && !role) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const payload = item
      ? { ...fields, action: converting ? "convert" : action, version: item.auth_version,
        ...(converting && { expectedEmail: item.email }) }
      : { ...fields, ...(owner && { role: "admin" }), idempotencyKey: requestId };
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(item ? "/api/admin/users/" + item.id + "/action" : "/api/admin/users", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(body.error || "Unable to save. Refresh the account and try again.");
        return;
      }
      if (converting || action === "recovery") {
        if (!body.data?.recoveryUrl || !body.data.expiresAt) throw new Error();
        setLink(body.data);
        saved("One-time link issued. Access is pending password setup.", item?.email);
      } else {
        saved(creating ? "Account created. Verify the recipient, then issue a setup link." : "Account updated.", String(item?.email ?? fields.email).trim());
        close();
      }
    } catch {
      setError("Change unconfirmed. Refresh the directory before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return <Modal isOpen onClose={close} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={false}
    size={link ? "sm" : creating || action === "metadata" || converting ? "lg" : "md"}
    className="staff-task-dialog ax-dialog" title={link ? "One-time link ready" : title}
    description={item ? item.name + " · " + item.email : undefined}
    footer={<div className="staff-task-actions">
      {!link && <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>}
      {link ? <button className="btn btn-primary" onClick={close}>Done</button>
        : <button className={limiting ? "btn btn-accent danger-action" : "btn btn-primary"} type="submit" form="ax-task" disabled={busy || (action === "status" && !status) || (action === "role" && !role)}>{busy ? "Saving…" : title}</button>}
    </div>}>
    {link ? <OneTimeLink link={link} /> : <form className="ax-form" id="ax-task" onSubmit={submit}>
      <fieldset disabled={busy} className={creating || converting || action === "metadata" ? "ax-fields" : undefined}>
        {(creating || action === "metadata") && <>
          <label className={owner && creating ? "ax-wide" : undefined}>Full name<input name="name" required minLength={2} maxLength={120} defaultValue={item?.name} /></label>
          {creating && <label>Email<input type="email" name="email" required maxLength={200} /></label>}
          <label>Phone (optional)<input type="tel" name="phone" maxLength={30} defaultValue={item?.phone ?? ""} /></label>
        </>}
        {((creating && !owner) || action === "role") &&
          <label className={converting ? "ax-wide" : undefined}>{creating ? "Role" : "New role"}<select required name="role" value={role} onChange={event => setRole(event.target.value)}>
            <option value="" disabled>Choose a role</option>
            {ADMIN_ASSIGNABLE_ROLES.filter(value => value !== item?.role).map(value =>
              <option value={value} key={value}>{roleName(value)}</option>)}
          </select></label>}
        {action === "status" && <label>New status<select name="status" required value={status} onChange={event => setStatus(event.target.value)}>
          <option value="" disabled>Choose a status</option>
          {["active", "inactive", "suspended"].filter(value => value !== item?.account_status && !(value === "active" && item?.recovery_required))
            .map(value => <option key={value} value={value}>{roleName(value)}</option>)}
        </select></label>}
        {item && item.role !== "guest" && (action === "role" || action === "recovery" || (action === "status" && status && status !== "active")) && <LeftBehind id={item.id} />}
        {(creating || converting || action === "metadata") && <>
          <label>Department (optional)<input name="department" maxLength={80} defaultValue={item?.department ?? (owner ? "Administration" : "")} /></label>
          <label>Employee reference (optional)<input name="employeeReference" maxLength={80} defaultValue={item?.employee_reference ?? ""} /></label>
        </>}
        <div className={"ax-impact ax-wide" + (limiting ? " ax-left" : "")} aria-live="polite">
          {action === "recovery" ? <KeyRound size={18} /> : <ShieldCheck size={18} />}
          <div>
            {role && <>
              <strong>{item && <>{roleName(item.role)}<ArrowRight size={16} /></>}{roleName(role)}</strong>
              <ul className="ax-can" aria-label={roleName(role) + " permissions"}>
                {ROLE_CAPABILITIES[role as keyof typeof ROLE_CAPABILITIES].map(text => <li key={text}><Check size={16} />{text}</li>)}
              </ul>
            </>}
            {status && item && <strong>{accountState(item)}<ArrowRight size={16} />{status === "inactive" && item.recovery_required ? "Setup pending" : roleName(status)}</strong>}
            <p>{impact}</p>
          </div>
        </div>
        <label className="ax-wide">Reason for this change<textarea required minLength={3} maxLength={500} name="reason" rows={2} placeholder="Recorded in the audit log" /></label>
      </fieldset>
      {error && <div role="alert">{error}</div>}
    </form>}
  </Modal>;
}
