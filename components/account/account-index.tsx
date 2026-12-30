"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Bell, Camera, ChevronRight, KeyRound, Moon, ShieldCheck, Sun, UserRound } from "lucide-react";
import { roleName } from "@/lib/access";
import { useTheme } from "@/lib/theme";
import { Modal } from "@/components/ui/Modal";
import { ProfilePhoto } from "@/components/ui/profile-photo";
import { ProfilePhotoSettings } from "@/components/ui/profile-photo-settings";
import { SoundToggleRow } from "@/components/ui/sound-toggle";
import { PasswordForm } from "./account-forms";
import { GuestPassword } from "./create-password";
import { AccountEdits, type EditState } from "./account-edits";
import "@/components/customer/guest-account.css";

const sections = {
  profile: { title: "Personal details", Icon: UserRound, href: "/account/profile" },
  photo: { title: "Profile photo", Icon: Camera, href: "/account/settings?section=photo" },
  security: { title: "Sign-in security", Icon: KeyRound, href: "/account/settings?section=security" },
  preferences: { title: "Preferences", Icon: Bell, href: "/account/settings" },
};
type Section = keyof typeof sections;
type Destination = Section | "privacy" | "help";
const keys = Object.keys(sections) as Section[];
const destination = (key: Destination) => key === "privacy" ? "/privacy" : key === "help" ? "/account/help#front-desk" : sections[key].href;

function Appearance() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const Icon = dark ? Moon : Sun;
  return <div className="index-preference">
    <span className="index-symbol"><Icon aria-hidden size={20} /></span>
    <div><b>Appearance</b><small>{dark ? "Dark" : "Light"} mode</small></div>
    <button type="button" className="index-switch" role="switch" aria-label="Dark mode" aria-checked={dark} onClick={toggle}><span /></button>
  </div>;
}

export function AccountIndex({ name, role, profile, section, onBusyChange }: {
  name: string;
  role: string;
  profile?: ReactNode;
  section?: "photo" | "security" | "preferences";
  onBusyChange?: (busy: boolean) => void;
}) {
  const guest = role === "guest";
  const [staffSection, setStaffSection] = useState<Section>("preferences");
  const current = guest ? profile ? "profile" : section ?? "preferences" : staffSection;
  const router = useRouter();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [edits, setEdits] = useState<EditState>({ dirty: false, busy: false });
  const [pending, setPending] = useState<Destination | null>(null);
  const busy = edits.busy;
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => {
    if (!edits.dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edits.dirty]);

  function navigate(next: Destination) {
    setPending(null);
    if (guest) router.push(destination(next));
    else if (next !== "privacy" && next !== "help") {
      setStaffSection(next);
      requestAnimationFrame(() => heading.current?.focus());
    }
  }
  function select(next: Destination) {
    if (busy || next === current) return;
    if (edits.dirty) setPending(next);
    else navigate(next);
  }
  function guard(next: Destination) {
    return (event: { preventDefault: () => void }) => {
      if (busy || edits.dirty || next === current) {
        event.preventDefault();
        if (edits.dirty && !busy && next !== current) setPending(next);
      }
    };
  }
  const label = edits.name || name || roleName(role);
  const portrait = <><ProfilePhoto self size={58} /><span><Camera aria-hidden size={16} /></span></>;
  return <div className="account-index-root">
    {guest && <header className="index-heading">
      <h1>My account</h1>
      <Link href="/privacy" onNavigate={guard("privacy")}><ShieldCheck aria-hidden size={17} />Privacy</Link>
    </header>}
    <div className="account-index">
      <div className="account-index-sidebar">
        <div className="index-person">
          {guest ? <Link href={sections.photo.href} onNavigate={guard("photo")} aria-label="Manage profile photo" className="index-portrait">{portrait}</Link>
            : <button type="button" onClick={() => select("photo")} className="index-portrait" aria-label="Manage profile photo">{portrait}</button>}
          <div><strong>{label}</strong><small>{roleName(role)}</small></div>
        </div>
        <nav aria-label="Account settings">
          {keys.filter(key => guest || key !== "profile").map(key => {
            const { Icon, title, href } = sections[key];
            const short = key === "photo" ? "Photo" : key === "security" ? "Security" : null;
            const content = <><Icon size={19} aria-hidden /><span>{title}</span>
              {!guest && short && <span className="index-short">{short}</span>}
              <ChevronRight size={16} aria-hidden /></>;
            return guest ? <Link key={key} href={href} prefetch={false} aria-current={current === key ? "page" : undefined}
              onNavigate={guard(key)}>{content}</Link>
              : <button key={key} type="button" aria-label={title} aria-current={current === key ? "true" : undefined}
                disabled={busy} onClick={() => select(key)}>{content}</button>;
          })}
        </nav>
      </div>
      <section key={current} className="account-index-content" aria-labelledby={headingId}>
        <h2 ref={heading} tabIndex={-1} id={headingId}>{sections[current].title}</h2>
        <AccountEdits.Provider value={{ report: setEdits, onContact: guard("help") }}>
          {current === "profile" && profile}
          {current === "photo" && <ProfilePhotoSettings />}
          {current === "security" && (guest ? <GuestPassword guestPage /> : <PasswordForm guestPage />)}
          {current === "preferences" && <>
            {guest ? <div className="index-preference"><span className="index-symbol"><Bell size={20} aria-hidden /></span>
              <div><b>Notifications</b><small>Stay updates</small></div>
              <Link className="btn btn-soft" href="/account/notifications">View inbox <ArrowUpRight size={16} aria-hidden /></Link>
            </div> : <Appearance />}
            <SoundToggleRow />
          </>}
        </AccountEdits.Provider>
      </section>
    </div>
    {pending && <Modal isOpen title="Discard changes?" className="index-discard" size="sm" onClose={() => setPending(null)}
      footer={<><button type="button" className="btn btn-soft" onClick={() => setPending(null)}>Keep editing</button>
        <button type="button" className="btn btn-danger" onClick={() => { setEdits({ dirty: false, busy: false }); navigate(pending); }}>Discard</button></>}>
      <p>Your {current === "profile" ? "personal details" : "sign-in changes"} won’t be saved.</p>
    </Modal>}
  </div>;
}
