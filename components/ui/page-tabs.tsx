"use client";

import {
  ArrowLeft, BookOpen, Building2, ChartSpline, ClipboardCheck, CreditCard, DoorOpen,
  FileClock, HandCoins, Hotel, Image as Photo, KeyRound, MonitorCheck, Network,
  Receipt, ScrollText, ShieldCheck, Tags, UsersRound, WalletCards, type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { familyOf, type MenuFamilies } from "@/config/menu-families";
import { SlidingRail } from "./sliding-rail";

// Keys come from the role's permitted menu family. An icon never adds a page.
const pageIcons: Partial<Record<string, LucideIcon>> = {
  users: UsersRound, admins: UsersRound, roles: ShieldCheck, reports: ClipboardCheck,
  rooms: DoorOpen, room_types: Photo, promo_codes: Tags, audit: FileClock, password_resets: KeyRound,
  system: MonitorCheck, integration_status: Network, insights: ChartSpline, operations: Hotel,
  departments: Building2, policy: ScrollText, payments: CreditCard, folios: Receipt, cash_shifts: WalletCards,
  reconciliation: HandCoins, hotel_operations: Hotel, team_operations: BookOpen,
};

/** The pages that share one menu entry, above the page's own controls. */
export function PageTabs<K extends string>({ families, page, nameOf, onOpen, icons }: {
  families: MenuFamilies<K>; page: K; nameOf: (page: K) => string | undefined; onOpen: (page: K) => void;
  icons?: Partial<Record<K, ReactNode>>;
}) {
  const bar = useRef<HTMLElement>(null);
  const shown = useRef(page);
  // A button that opens another tab leaves with its page. Keep keyboard focus on the tab it opened.
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    if (document.activeElement === document.body) {
      bar.current?.querySelector<HTMLElement>("[aria-current], [data-back]")?.focus({ preventScroll: true });
    }
  }, [page]);

  const family = familyOf(families, page);
  const name = family && (family.label ?? nameOf(family.main));
  if (family?.linked?.includes(page)) {
    return <nav ref={bar} className="page-tabs" aria-label="Back">
      <button type="button" data-back onClick={() => onOpen(family.main)}><ArrowLeft size={16} aria-hidden="true" />{name}</button>
    </nav>;
  }
  if (!family?.tabs) return null;
  const current = family.tabs.some(([tab]) => tab === page) ? page : family.main;
  return <nav ref={bar} className="page-tabs" aria-label={`${name} pages`}>
    <SlidingRail active={current} className="page-tabs-rail" scrollControls>
      {family.tabs.map(([tab, title]) => {
        const Icon = pageIcons[tab];
        return <button key={tab} type="button" aria-current={tab === current ? "page" : undefined}
          onClick={() => onOpen(tab)}>{icons?.[tab] ?? (Icon && <Icon size={16} aria-hidden />)}{title}</button>;
      })}
    </SlidingRail>
  </nav>;
}
