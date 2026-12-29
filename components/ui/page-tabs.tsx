"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { familyOf, type MenuFamilies } from "@/config/menu-families";
import { SlidingRail } from "./sliding-rail";

/** The pages that share one menu entry. It continues the top bar, above the page and its own controls. */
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
    <SlidingRail active={current} className="page-tabs-rail" markerClass="page-tabs-marker">
      {family.tabs.map(([tab, title]) => <button key={tab} type="button" aria-current={tab === current ? "page" : undefined}
        onClick={() => onOpen(tab)}>{icons?.[tab]}{title}</button>)}
    </SlidingRail>
  </nav>;
}
