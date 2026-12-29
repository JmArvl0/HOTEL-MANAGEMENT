"use client";

import Link from "next/link";
import { SlidingRail } from "./sliding-rail";
import {
  ArrowLeft, BookOpen, BriefcaseBusiness, Building2, ChevronDown, ChevronRight,
  ClipboardList, ConciergeBell, Crown, History, LayoutGrid, PanelLeft, Pin, Search,
  Settings, ShieldCheck, SlidersHorizontal, Users, Wallet, X,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import { familyOf, foldGroups, menuKey, type MenuFamilies } from "@/config/menu-families";
import { HavenLogo } from "./haven-logo";
import { LayoutChoices, useSidebarPreferences, type SidebarLayout } from "./sidebar-preferences";

type Entry<K extends string> = { section: K; label: string; icon: ElementType; href?: string };
type Group<K extends string> = { id: string; label: string; items: Entry<K>[] };
type Props<K extends string> = {
  id: string;
  userId: string;
  role: string;
  roleLabel: string;
  groups: Group<K>[];
  /** Pages that share one row. The menu shows the row; the page shows the tabs. */
  families?: MenuFamilies<K>;
  section: K | undefined;
  onSelect?: (key: K) => void;
  badges?: Partial<Record<K, number>>;
  mobile: boolean;
  onClose: () => void;
  onSearch: () => void;
  detail?: ReactNode;
  children?: ReactNode;
};

export function governanceGroups<K extends string>(
  groups: { id: string; label: string; sections: K[] }[],
  entries: [K, string, ElementType][],
): Group<K>[] {
  return groups.map(group => ({
    ...group,
    items: entries.filter(([key]) => group.sections.includes(key)).map(([section, label, icon]) => ({ section, label, icon })),
  }));
}

export const badgeLabel = (count: number) => count > 99 ? "99+" : String(count);
const groupIcons: Record<string, ElementType> = {
  front_office: ConciergeBell, operations: ClipboardList, finance: Wallet, management: BriefcaseBusiness,
  governance: ShieldCheck, executive: Crown, catalog: BookOpen, accounts: Users, configuration: Settings,
  stay: Building2, services: ConciergeBell, support: BookOpen,
};
type Panel = "preferences" | "shortcuts" | "directory" | "group";

// The same component serves guest links and staff actions. Only its parent knows
// which destinations are authorized and how a page is opened.
export function AccountSidebar<K extends string>({ families = [], groups, section, ...props }: Props<K>) {
  return <SidebarBody key={props.role + ":" + props.userId} {...props} families={families}
    groups={foldGroups(families, groups)} section={section && menuKey(families, section)} />;
}

function RailEntry<K extends string>({ group, rows, section, count, hasDetail, onSelect, onBrowse }: {
  group: Group<K>; rows: Entry<K>[]; section?: K; count: number; hasDetail: boolean;
  onSelect: (key: K) => void; onBrowse: (key: string) => void;
}) {
  if (!rows.length) return null;
  const direct = rows.length === 1 && !(rows[0].section === section && hasDetail) ? rows[0] : null;
  const Icon = direct?.icon ?? groupIcons[group.id] ?? LayoutGrid;
  const name = direct?.label ?? group.label;
  const attr = {
    title: name, "aria-label": count ? name + ", " + count + " pending" : name,
    "data-current": rows.some(row => row.section === section) || undefined,
    className: "sn-icon",
  };
  const content = <><Icon size={20} />{count > 0 && <i />}</>;
  if (direct?.href) return <Link {...attr} href={direct.href} onClick={() => onSelect(direct.section)}>{content}</Link>;
  return <button type="button" {...attr} onClick={() => direct ? onSelect(direct.section) : onBrowse(group.id)}>{content}</button>;
}

// The rail and list are already mounted. Toggling the overlay only changes
// visibility and keyboard access, never a dashboard or menu render.
function useAutoHide(enabled: boolean) {
  const aside = useRef<HTMLElement>(null);
  const timer = useRef<number>(undefined);
  const cancel = useCallback(() => window.clearTimeout(timer.current), []);
  const reveal = useCallback((visible: boolean) => {
    cancel();
    const side = aside.current;
    const rail = side?.querySelector<HTMLElement>(".sn-rail");
    const list = side?.querySelector<HTMLElement>(".sn-list");
    if (!side || !list || !rail) return;
    if (visible) side.dataset.open = "true";
    else delete side.dataset.open;
    rail.inert = visible;
    list.inert = !visible;
    rail.querySelector(".sn-reveal")?.setAttribute("aria-expanded", String(visible));
  }, [cancel]);
  const hide = useCallback(() => reveal(false), [reveal]);

  useLayoutEffect(() => {
    const side = aside.current;
    if (!enabled || !side) return;
    hide();
    function enter(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !side) return;
      cancel();
      if (side.dataset.open || side.querySelector("dialog[open]")) return;
      timer.current = window.setTimeout(() => {
        if (side.matches(":hover") && !side.querySelector(".sn-prefs:hover")) reveal(true);
      }, 200);
    }
    function leave() {
      cancel();
      if (!side?.dataset.open) return;
      timer.current = window.setTimeout(() => {
        if (!side.querySelector("dialog[open], :focus-visible")) hide();
      }, 350);
    }
    function outside(event: Event) {
      if (side?.dataset.open && !side.contains(event.target as Node)) hide();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !side?.dataset.open || side.querySelector("dialog[open]")) return;
      hide();
      side.querySelector<HTMLButtonElement>(".sn-reveal")?.focus({ preventScroll: true });
    }
    // Pausing over preferences should not open the list. Start its hover
    // delay when the pointer moves from that button into the rail instead.
    const prefs = side.querySelector<HTMLButtonElement>(".sn-rail .sn-prefs");
    prefs?.addEventListener("pointerleave", enter);
    side.addEventListener("pointerenter", enter);
    side.addEventListener("pointerleave", leave);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      cancel();
      delete side.dataset.open;
      side.querySelectorAll<HTMLElement>(".sn-rail,.sn-list").forEach(layer => { layer.inert = false; });
      prefs?.removeEventListener("pointerleave", enter);
      side.removeEventListener("pointerenter", enter);
      side.removeEventListener("pointerleave", leave);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [cancel, enabled, hide, reveal]);
  return { aside, reveal, hide, cancel };
}

function SidebarBody<K extends string>({
  id, role, userId, roleLabel, groups, families, section, onSelect, onClose, onSearch,
  mobile, badges, children, detail,
}: Props<K> & { families: MenuFamilies<K> }) {
  const { prefs, update } = useSidebarPreferences(userId, role);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [category, setCategory] = useState("");
  const [index, setIndex] = useState<string | null>(null);
  const [manual, setManual] = useState<{ at: K | undefined; group: string } | null>(null);
  // Keep Recent in a stable order until it is opened again.
  const [snapshot, setSnapshot] = useState<string[] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { layout } = prefs;
  const rail = layout !== "expanded" && !mobile;
  const auto = layout === "auto" && !mobile;
  const { aside, reveal, hide, cancel } = useAutoHide(auto);
  const pages = groups.flatMap(group => group.items);
  const home = pages[0];
  const byKey = new Map<string, Entry<K>>(pages.map(item => [item.section, item]));
  // A shortcut saved for a page that now shares a row opens that row.
  const fold = (ids: string[]) => [...new Set(ids.map(key => menuKey(families, key as K)))];
  const resolve = (ids: string[]) => fold(ids).flatMap(key => byKey.get(key) ?? []);
  const pins = fold(prefs.pins);
  const shortcuts = resolve(snapshot ?? pins);
  const visible = shortcuts.slice(0, 3);
  const activeGroup = groups.find(group => group.items.some(item => item.section === section));
  const activeInGroup = section !== home?.section && !visible.some(item => item.section === section);
  const current = manual && manual.at === section ? manual.group
    : (activeInGroup ? activeGroup?.id : undefined) ?? prefs.group;
  const menuGroup = groups.find(group => group.id === category);
  const indexGroup = groups.find(group => group.id === index);
  const total = (rows: Entry<K>[]) => rows.reduce((n, row) => n + (badges?.[row.section] ?? 0), 0);

  const closeDrawer = useEffectEvent(onClose);
  useEffect(() => {
    if (!mobile) return;
    const opener = document.activeElement;
    const screen = window.matchMedia(role === "customer" ? "(max-width:900px)" : "(max-width:1000px)");
    const resize = () => { if (!screen.matches) closeDrawer(); };
    const frame = requestAnimationFrame(() => close.current?.focus({ preventScroll: true }));
    screen.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(frame);
      screen.removeEventListener("change", resize);
      if (screen.matches && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [mobile, role]);

  useEffect(() => {
    if (!panel) return;
    const modal = dialog.current!;
    const previous = document.activeElement;
    modal.showModal();
    modal.querySelector<HTMLButtonElement>('[data-layout][aria-pressed="true"]')?.focus();
    return () => {
      modal.close();
      if (previous instanceof HTMLElement && previous.isConnected && !previous.closest("[inert]")) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [panel]);

  function show(next: Panel, group = "") {
    cancel();
    setCategory(group);
    setPanel(next);
  }
  function choose(value: SidebarLayout) {
    hide();
    setPanel(null);
    setIndex(null);
    update({ layout: value });
    requestAnimationFrame(() => aside.current?.querySelector<HTMLButtonElement>(".sn-prefs")?.focus({ preventScroll: true }));
  }
  function select(key: K) {
    hide();
    setPanel(null);
    setManual(null);
    if (key !== home.section) update({ recent: [key, ...prefs.recent.filter(id => id !== key)].slice(0, 6) });
    if (index !== null) setIndex(groups.find(g => g.items.some(row => row.section === key))?.id ?? "");
    onSelect?.(key);
    onClose();
  }
  function search() {
    hide();
    onClose();
    onSearch();
  }
  function badge(count = 0) {
    return count > 0 && <i className="sn-count">{badgeLabel(count)}</i>;
  }
  function row(item: Entry<K>, editable = false) {
    const { section: key, icon: Icon, label, href } = item;
    const active = key === section;
    const inside = familyOf(families, key)?.tabs?.map(([, name]) => name).join(", ");
    const content = <><Icon size={17} aria-hidden /><span>{label}{editable && inside && <small>{inside}</small>}</span>{badge(badges?.[key])}</>;
    const attr = { className: "sn-row", title: inside ? `${label}: ${inside}` : label, "aria-current": active ? "page" as const : undefined };
    const pinned = pins.includes(key);
    return <div key={key}>
      <div className="sn-entry">
        {href ? <Link {...attr} href={href} onClick={e => {
          if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) select(key);
        }}>{content}</Link> : <button type="button" {...attr} onClick={() => select(key)}>{content}</button>}
        {editable && <button type="button" className="sn-icon" aria-pressed={pinned}
          aria-label={(pinned ? "Unpin " : "Pin ") + label}
          onClick={() => update({ pins: pinned ? pins.filter(id => id !== key) : [key, ...pins] })}>
          <Pin size={15} aria-hidden />
        </button>}
      </div>
      {active && detail && <div className="sn-detail" onClick={() => { hide(); setPanel(null); onClose(); }}>{detail}</div>}
    </div>;
  }
  function options() {
    return <button className="sn-icon sn-prefs" type="button" title="Sidebar preferences" aria-label="Sidebar preferences"
      aria-haspopup="dialog" onClick={() => show("preferences")}><PanelLeft size={18} /><ChevronDown size={12} /></button>;
  }
  function tabs() {
    return <div className="sn-tabs">
      <SlidingRail active={snapshot ? "recent" : "pinned"} role="group" aria-label="Shortcuts">
      <button type="button" aria-pressed={!snapshot} onClick={() => setSnapshot(null)}><Pin size={13} />Pinned</button>
      <button type="button" aria-pressed={!!snapshot} onClick={() => setSnapshot(prefs.recent)}><History size={14} />Recent</button>
      </SlidingRail>
      <button type="button" className="sn-icon" onClick={() => show("directory")} aria-label="Manage shortcuts" title="Manage shortcuts"><SlidersHorizontal size={15} /></button>
    </div>;
  }
  function list(group: Group<K>) {
    const rows = group.items.filter(item => item !== home && !visible.includes(item));
    if (!rows.length) return null;
    if (rows.length === 1 || role === "customer") return rows.map(item => row(item));
    const expanded = current === group.id;
    const Icon = groupIcons[group.id] ?? LayoutGrid;
    return <div key={group.id} data-nav-group={group.id}>
      <button type="button" className="sn-row" aria-expanded={expanded} aria-controls={id + "-" + group.id}
        data-current={!expanded && activeInGroup && activeGroup === group || undefined} onClick={() => {
          const value = expanded ? "" : group.id;
          setManual({ at: section, group: value });
          update({ group: value });
        }}>
        <Icon size={17} /><span>{group.label}</span>{!expanded && badge(total(rows))}<ChevronRight className="sn-chevron" size={15} />
      </button>
      <div id={id + "-" + group.id} className="sn-branch" hidden={!expanded}>{rows.map(item => row(item))}</div>
    </div>;
  }
  function directory() {
    return groups.map(group => <div key={group.id}><h3>{group.label}</h3>{group.items.map(item => row(item, true))}</div>);
  }
  const title = panel === "preferences" ? "How wide should the menu be?" : panel === "group" ? menuGroup?.label
    : panel === "shortcuts" ? "Shortcuts" : "Manage shortcuts";
  return <aside id={id} ref={aside} className="account-sidebar" data-layout={layout}
    data-mobile={mobile || undefined} aria-label={roleLabel + " navigation"} role={mobile ? "dialog" : undefined}
    aria-modal={mobile || undefined}
    onKeyDown={event => {
      if (panel === "preferences" && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        const choices = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("dialog [data-layout]"));
        const index = choices.indexOf(event.target as HTMLButtonElement);
        if (index >= 0) {
          event.preventDefault();
          choices[(index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length].focus();
        }
      }
      if (panel && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        setPanel(null);
        hide();
        if (mobile) onClose();
      }
      if (panel || !mobile) return;
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key !== "Tab") return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)"))
        .filter(item => item.getClientRects().length);
      if (event.shiftKey && event.target === controls[0]) {
        event.preventDefault(); controls.at(-1)?.focus();
      } else if (!event.shiftKey && event.target === controls.at(-1)) {
        event.preventDefault(); controls[0]?.focus();
      }
    }}>
    {rail && <div className="sn-rail">
      {auto ? <button type="button" className="sn-icon sn-reveal" title="Show menu" aria-label="Show menu" aria-expanded={false}
        onClick={() => { reveal(true); aside.current?.querySelector<HTMLButtonElement>(".sn-list .sn-prefs")?.focus(); }}>
        <HavenLogo size={34} /></button> : <Link href="/" aria-label="Hotel homepage" className="sn-icon"><HavenLogo size={34} /></Link>}
      {options()}
      <nav className="sn-scroll" aria-label="Sections">
        <button type="button" className="sn-icon" onClick={search} title="Find a page" aria-label="Find a page"><Search size={20} /></button>
        <button type="button" className="sn-icon" onClick={() => { setSnapshot(null); show("shortcuts"); }} title="Shortcuts" aria-label="Shortcuts"><Pin size={20} /></button>
        <hr />
        {home && <RailEntry group={groups[0]} rows={[home]} section={section} count={0} hasDetail={false}
          onSelect={select} onBrowse={key => show("group", key)} />}
        {groups.map(group => {
          const rows = group.items.filter(item => item !== home);
          return <RailEntry key={group.id} group={group} rows={rows} section={section} count={total(rows)}
            hasDetail={!!detail} onSelect={select} onBrowse={key => show("group", key)} />;
        })}
      </nav>
      <button type="button" className="sn-icon" onClick={() => show("directory")} title="All pages" aria-label="All pages"><LayoutGrid size={20} /></button>
    </div>}
    {(!rail || auto) && <div className="sn-list">
      <div className="sn-brand">
        <Link href="/" aria-label="Hotel homepage" onClick={onClose}><HavenLogo size={34} /><span>HAVEN<small>{roleLabel}</small></span></Link>
        {mobile ? <button type="button" ref={close} className="sn-icon" aria-label="Close navigation" onClick={onClose}><X size={18} /></button> : <>
          {auto && <button type="button" className="sn-icon" title="Keep sidebar expanded" aria-label="Keep sidebar expanded" onClick={() => choose("expanded")}><Pin size={15} /></button>}
          {options()}
        </>}
      </div>
      <button type="button" className="sn-search" onClick={search}><Search size={16} />Find a page<kbd>Ctrl K</kbd></button>
      <nav className="sn-scroll" data-testid="sidebar" aria-label="Modules">
        {index === null ? <>
          {tabs()}
          {visible.length ? visible.map(item => row(item)) : <p>{snapshot ? "No recent pages yet." : "Pin a page for quick access."}</p>}
          {shortcuts.length > 3 && <button className="sn-more" type="button" onClick={() => show("shortcuts")}>View all {shortcuts.length} {snapshot ? "recent" : "pinned"}</button>}
          <hr />
          {home && !visible.includes(home) && row(home)}
          {groups.map(list)}
        </> : <>
          <button type="button" className="sn-row" onClick={() => setIndex(index ? "" : null)}><ArrowLeft size={17} />{index ? "All pages" : "My shortcuts"}</button>
          <h3>{indexGroup?.label ?? "All pages"}</h3>
          {indexGroup ? indexGroup.items.map(item => row(item, true)) : groups.map(group => {
            const Icon = groupIcons[group.id] ?? LayoutGrid;
            return group.items.length === 1 ? row(group.items[0], true) :
              <button type="button" className="sn-row" key={group.id} onClick={() => setIndex(group.id)}>
                <Icon size={17} /><span>{group.label}<small>{group.items.length} pages</small></span><ChevronRight size={15} />
              </button>;
          })}
        </>}
      </nav>
      <div className="sn-foot">
        {index === null ? <button type="button" className="sn-row" onClick={() => setIndex("")}><LayoutGrid size={17} /><span>All pages</span>{pages.length}<ChevronRight size={15} /></button>
          : <button type="button" className="sn-row" onClick={() => setIndex(null)}><ArrowLeft size={17} />My shortcuts</button>}
      </div>
      {children}
    </div>}
    {panel && <dialog ref={dialog} aria-label={title} className={"sn-popup sn-" + panel}
      onCancel={event => { event.preventDefault(); setPanel(null); }}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (e.clientX < box.x || e.clientX > box.right || e.clientY < box.y || e.clientY > box.bottom) setPanel(null);
      }}>
      <div className="sn-popup-title"><strong>{title}</strong>
        <button type="button" className="sn-icon" aria-label="Close" onClick={() => setPanel(null)}><X size={17} /></button></div>
      {panel === "preferences"
        ? <LayoutChoices value={{...prefs, layout}} onChoose={choose} onRemember={remember => update({ remember })} />
        : <div className="sn-results sn-scroll">{panel === "group" ? menuGroup?.items.filter(item => item !== home).map(item => row(item, true))
          : panel === "shortcuts" ? <>{tabs()}{shortcuts.length ? shortcuts.map(item => row(item, true)) : <p>No shortcuts yet.</p>}</>
          : directory()}</div>}
    </dialog>}
  </aside>;
}
