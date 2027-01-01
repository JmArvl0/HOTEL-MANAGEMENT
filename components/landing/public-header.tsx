"use client";

import Link from "next/link";
import { getSession } from "next-auth/react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ArrowRight, ArrowUp, CalendarDays, ChevronDown, Menu, Phone, UserRound, X } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import { HavenLogo } from "@/components/ui/haven-logo";
import type { OperationalPolicy } from "@/lib/hotel-policy";
import { savePublicStay, usePublicStay } from "@/lib/public-stay";
import { nightsOf, plural, rangeLabel, stayQuery, type PublicStay } from "@/lib/stay-label";
import { closeSheet, Sheet, StayEditor } from "./stay-editor";
import "./public-header.css";

export type PublicPage = "home" | "rooms" | "gallery" | "policy";
const ROOMS = "/booking/search";
/** `section` is the homepage section that marks the link as current while scrolling. */
const LINKS: { label: string; href: string; page?: PublicPage; section?: string }[] = [
  { label: "Rooms", href: ROOMS, page: "rooms", section: "stay" }, { label: "Amenities & dining", href: "/#amenities", section: "amenities" },
  { label: "Gallery", href: "/gallery", page: "gallery", section: "gallery" }, { label: "Location", href: "/#how-to-go", section: "how-to-go" },
  { label: "FAQ", href: "/#faq", section: "faq" }, { label: "Booking policy", href: "/booking-policy", page: "policy" },
];
const plainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** Which homepage section is under the header, and whether "Back to top" helps. */
function useScrollPlace(home: boolean, sections: string[]) {
  const [section, setSection] = useState(""), [far, setFar] = useState(false), bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const footer = document.querySelector(".hotel-footer");
      setFar(!(footer && footer.getBoundingClientRect().top < window.innerHeight) && window.scrollY > Math.max(320, window.innerHeight * .6));
      if (!home) return;
      const marker = (bar.current?.offsetHeight ?? 76) + Math.min(96, window.innerHeight * .12);
      const placed = sections.flatMap(id => { const box = document.getElementById(id)?.getBoundingClientRect(); return box?.height ? [{ id, top: box.top }] : []; }).sort((a, b) => a.top - b.top);
      const atBottom = window.scrollY > 24 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      setSection((atBottom ? placed.at(-1) : placed.filter(item => item.top <= marker).at(-1))?.id ?? "");
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, [home, sections]);
  return { bar, section, far };
}

export function PublicHeader({ page, stay: pageStay, results = ROOMS, name = "Haven Hotel", phone, hours, hidden, maxGuests, policy }: {
  page?: PublicPage;
  /** The stay this page was opened with. Leave it out on pages that do not show rooms. */
  stay?: PublicStay | null;
  /** Page that shows rooms for the chosen dates. */
  results?: string;
  name?: string; phone?: string; hours?: string;
  /** Homepage sections that the hotel turned off. */
  hidden?: string[]; maxGuests: number; policy: OperationalPolicy;
}) {
  const [menu, setMenu] = useState(false), [editing, setEditing] = useState(false), [signedIn, setSignedIn] = useState(false);
  const { stay: kept } = usePublicStay(), onRooms = pageStay !== undefined, stay = onRooms ? pageStay : kept, home = page === "home";
  const links = useMemo(() => LINKS.filter(link => !link.section || !hidden?.includes(link.section)), [hidden]);
  const sections = useMemo(() => links.flatMap(link => link.section ?? []), [links]);
  const { bar, section, far } = useScrollPlace(home, sections);
  const account = signedIn ? { href: "/account", label: "My account" } : { href: "/login", label: "Log in" };
  const roomsHref = kept ? `${ROOMS}?${stayQuery(kept)}` : ROOMS;
  const hrefOf = (link: typeof LINKS[number]) => {
    if (link.page === "rooms") return roomsHref;
    if (page === "policy" && link.section === "faq") return "#faq";
    return home && link.href.startsWith("/#") ? link.href.slice(1) : link.href;
  };
  const current = (link: typeof LINKS[number]) => link.page && link.page === page ? "page" as const : home && section && link.section === section ? "location" as const : undefined;

  useEffect(() => { if (pageStay) savePublicStay(pageStay); }, [pageStay]);
  useEffect(() => {
    let mounted = true;
    // Resolve the account label in the browser so public pages remain cacheable.
    void getSession({ broadcast: false }).then(session => { if (mounted) setSignedIn(Boolean(session?.user?.id && !session.user.disabled && !session.user.otpPending)); });
    return () => { mounted = false; };
  }, []);
  // "Choose dates" buttons and older #book-form links open the same editor.
  useEffect(() => {
    const open = () => setEditing(true);
    const linked = () => { if (location.hash !== "#book-form") return; history.replaceState(history.state, "", location.pathname + location.search); open(); };
    const timer = window.setTimeout(linked, 0);
    window.addEventListener(CHOOSE_DATES_EVENT, open); window.addEventListener("hashchange", linked);
    return () => { window.clearTimeout(timer); window.removeEventListener(CHOOSE_DATES_EVENT, open); window.removeEventListener("hashchange", linked); };
  }, []);

  function follow(event: MouseEvent, link: typeof LINKS[number]) {
    if (link.section === "amenities" && plainClick(event)) document.querySelectorAll<HTMLElement>("#amenities .hotel-amenities-layout, #amenities .hotel-amenities-facilities, #amenities .hotel-dining").forEach(element => { element.scrollTop = 0; });
  }
  const backToTop = () => {
    // Keep reload/back from returning to the old section after going to the top.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    bar.current?.querySelector<HTMLElement>(".public-brand")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  const clear = () => { savePublicStay(null); if (onRooms && pageStay) window.location.assign(results); };

  return <>
    <header className="public-bar" ref={bar}>
      <Link href="/" className="public-brand" aria-label={`${name} home`} aria-current={home ? "page" : undefined}>
        <HavenLogo size={40} /><span><b>HAVEN</b><small>Hotel &amp; Residences</small></span></Link>
      <nav className="public-links" aria-label="Primary">{links.map(link => <a key={link.label} href={hrefOf(link)} aria-current={current(link)} onClick={event => follow(event, link)}>{link.label}</a>)}</nav>
      <div className="public-actions">
        <Link href={account.href} className="public-login"><UserRound size={18} aria-hidden="true" />{account.label}</Link>
        {stay ? <div className="public-stay">
          <button type="button" aria-haspopup="dialog" aria-label={`Change your stay: ${rangeLabel(stay)}, ${plural(stay.guests, "guest")}`} onClick={() => setEditing(true)}>
            <CalendarDays size={18} aria-hidden="true" /><span><b>{rangeLabel(stay)}</b><small>{plural(stay.guests, "guest")}</small></span><ChevronDown size={16} aria-hidden="true" /></button>
          {!onRooms && <a href={roomsHref} className="public-solid">See rooms</a>}
        </div> : <button type="button" className="public-solid" aria-haspopup="dialog" onClick={() => setEditing(true)}>Book your stay</button>}
        <button type="button" className="public-icon public-menu" aria-label="Open menu" aria-haspopup="dialog" onClick={() => setMenu(true)}><Menu size={22} aria-hidden="true" /></button>
      </div>
    </header>
    {editing && <StayEditor stay={stay ?? kept} action={results} onRooms={onRooms} maxGuests={maxGuests} policy={policy} onSave={savePublicStay} onClear={stay ? clear : undefined} onClose={() => setEditing(false)} />}
    {menu && <Sheet className="public-drawer" label="Menu" onClose={() => setMenu(false)}>
      <div className="public-sheet-head"><h2>Menu</h2><button type="button" className="public-icon" aria-label="Close menu" onClick={closeSheet}><X size={20} aria-hidden="true" /></button></div>
      <button type="button" className="public-drawer-stay" onClick={event => { closeSheet(event); setEditing(true); }}><CalendarDays size={20} aria-hidden="true" /><span><b>{stay ? rangeLabel(stay) : "Book your stay"}</b><small>{stay ? `${plural(nightsOf(stay), "night")}, ${plural(stay.guests, "guest")}` : "Choose dates and guests"}</small></span><ArrowRight size={18} aria-hidden="true" /></button>
      <nav aria-label="Menu">{links.map(link => <a key={link.label} href={hrefOf(link)} aria-current={current(link)} onClick={event => { follow(event, link); closeSheet(event); }}>{link.label}{current(link) === "page" && <span>You are here</span>}</a>)}</nav>
      <div className="public-drawer-foot"><Link href={account.href} onClick={closeSheet}><UserRound size={18} aria-hidden="true" />{account.label}</Link>
        {phone ? <a href={`tel:${phone.replace(/[^+0-9]/g, "")}`}><Phone size={18} aria-hidden="true" /><span>Call Front Desk<small>{hours}</small></span></a> : <a href={home ? "#contact" : "/#contact"} onClick={closeSheet}><Phone size={18} aria-hidden="true" />Contact Front Desk</a>}</div>
    </Sheet>}
    {far && !menu && !editing && <button type="button" className="landing-back-to-top" onClick={backToTop} aria-label="Back to top" title="Back to top"><ArrowUp size={20} aria-hidden="true" /><span>Top</span></button>}
  </>;
}
