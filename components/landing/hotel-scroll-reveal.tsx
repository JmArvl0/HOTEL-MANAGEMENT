"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { MOTION_EASING, MOTION_TRAVEL } from "@/lib/motion/motion-config";
import { usePrefersReducedMotion } from "@/lib/motion/reduced-motion";

// Keep the hero immediately readable and let Gallery own its existing entrance.
// Observe content within sections so fixed-height layouts and dialogs stay put.
const TARGETS = [
  "#stay > header",
  "#stay .coast-room",
  "#stay .coast-catalog-empty",
  "#amenities > header",
  "#amenities .hotel-amenities-layout",
  "#reviews > header",
  "#reviews .coast-review-card",
  ".location-heading",
  ".location-main-grid",
  ".location-nearby-grid",
  ".location-guide-actions",
  "#contact > header",
  "#contact .hotel-contact-layout",
  "#faq > header",
  "#faq .hotel-arrival-content",
  ".hotel-closing > .hotel-closing-copy",
  ".hotel-closing > .hotel-actions",
].join(", ");

// Section entrances stay shorter than the gallery's own cinematic motion.
// Cards in one grid get short, uneven delays so the group reads as one entrance.
const REVEAL_DURATION = 650;
const PHOTO_DURATION = 1300;
const PHOTO_TARGETS = ".coast-room-photo > img, .location-photo-card > img, .location-nearby-photo img";
const CARD_DELAYS = [0, 50, 90, 120, 140];
function revealDelay(element: HTMLElement) {
  if (!element.matches(".coast-room, .coast-review-card")) return 0;
  const index = Array.prototype.indexOf.call(element.parentElement?.children ?? [], element);
  return CARD_DELAYS[Math.min(Math.max(index, 0), CARD_DELAYS.length - 1)];
}

export function HotelScrollReveal({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const seen = useRef(new WeakSet<HTMLElement>());
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const container = root.current;
    if (!container || reducedMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window) || !HTMLElement.prototype.animate) return;

    const animations = new Map<HTMLElement, Animation>();
    const observed = new WeakSet<HTMLElement>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const element = entry.target as HTMLElement;
        observer.unobserve(element);
        seen.current.add(element);
        if (element.contains(document.activeElement)) continue;

        // Only hide content when its entrance can actually play. SSR, no-JS,
        // unsupported browsers and everything waiting offscreen stay visible.
        const animation = element.animate([
          { opacity: 0, translate: `0 ${MOTION_TRAVEL.micro}px` },
          { opacity: 1, translate: "0 0" },
        ], { duration: REVEAL_DURATION, delay: revealDelay(element), fill: "backwards", easing: MOTION_EASING.premiumCss });
        animations.set(element, animation);
        animation.onfinish = animation.oncancel = () => animations.delete(element);

        // Photos settle from a slight zoom while their card fades in. The
        // individual `scale` property leaves the hover `transform` alone.
        element.querySelectorAll<HTMLElement>(PHOTO_TARGETS).forEach(photo => {
          const settle = photo.animate([{ scale: "1.12" }, { scale: "1" }], { duration: PHOTO_DURATION, delay: revealDelay(element), easing: MOTION_EASING.cinematicCss });
          animations.set(photo, settle);
          settle.onfinish = settle.oncancel = () => animations.delete(photo);
        });
      }
    }, { rootMargin: "0px 0px 4% 0px", threshold: 0 });

    function observeContent() {
      container!.querySelectorAll<HTMLElement>(TARGETS).forEach(element => {
        if (seen.current.has(element) || observed.has(element)) return;
        observed.add(element);
        const bounds = element.getBoundingClientRect();
        // Preserve the current view on hydration, restored scroll and anchor loads.
        if (bounds.top < window.innerHeight) {
          seen.current.add(element);
          return;
        }
        observer.observe(element);
      });
    }

    function revealFocusedContent(event: FocusEvent) {
      if (!(event.target instanceof Node)) return;
      for (const [element, animation] of animations) {
        if (element.contains(event.target)) animation.cancel();
      }
    }

    observeContent();
    // Location may arrive through Suspense after this component has hydrated.
    const mutations = new MutationObserver(observeContent);
    mutations.observe(container, { childList: true, subtree: true });
    container.addEventListener("focusin", revealFocusedContent);

    return () => {
      observer.disconnect();
      mutations.disconnect();
      container.removeEventListener("focusin", revealFocusedContent);
      animations.forEach(animation => animation.cancel());
    };
  }, [reducedMotion]);

  return <main ref={root} className="landing coastal-landing hotel-public hotel-home">{children}</main>;
}
