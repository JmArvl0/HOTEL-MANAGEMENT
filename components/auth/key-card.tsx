"use client";

import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { HavenLogo } from "@/components/ui/haven-logo";

type KeyCard = {
  name?: string;
  email?: string;
  /** Digits typed so far. Leave out on screens without a code. */
  digits?: number;
  status?: "error" | "open";
};

const SetKeyCard = createContext<(card: KeyCard) => void>(() => {});

/** Shows what the form is doing on the key card. It is only a picture, so a form never waits for it. */
export function useKeyCard({ name, email, digits, status }: KeyCard) {
  const set = useContext(SetKeyCard);
  useEffect(() => { set({ name, email, digits, status }); }, [set, name, email, digits, status]);
}

/** Only the decorative scene travels across the route change. */
export function KeyCardStage({ children }: { children: ReactNode }) {
  const [card, setCard] = useState<KeyCard>({});
  const face = useRef<HTMLDivElement>(null);
  const { name, email, digits, status } = card;

  function tilt(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || !face.current || status === "open") return;
    const { innerWidth, innerHeight } = window;
    face.current.style.setProperty("--tilt-x", (event.clientX / innerWidth - 0.5).toFixed(3));
    face.current.style.setProperty("--tilt-y", (event.clientY / innerHeight - 0.5).toFixed(3));
  }

  return (
    <SetKeyCard.Provider value={setCard}>
    <div className="haven-vault" data-key={status} data-code={digits === undefined ? undefined : ""} onPointerMove={tilt}>
      <div className="haven-vault__panel">{children}</div>
      <div className="key-scene" aria-hidden="true" data-code={digits === undefined ? undefined : ""}>
        <div className="key-camera">
          <div className="key-hinge">
            <div className="key-door-leaf">
              <i className="key-door-edge" />
              <i className="key-reader-light" />
              <span className="key-reader-digits">
                {Array.from({ length: 6 }, (_, index) => <i key={index} data-on={index < (digits ?? 0) || undefined} />)}
              </span>
              <i className="key-escutcheon" />
              <i className="key-spindle" />
              <i className="key-lever" />
              <i className="key-shadow" />
            </div>
          </div>
          <div className="key-jamb" />
        </div>
        <div className="key-card">
          <div className="key-card-face" ref={face}>
            <svg className="key-card-engraving" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth=".38">
              {Array.from({ length: 10 }, (_, i) => (
                <path key={i} transform={`translate(${i * 4.4},0)`} d="M74-8C-12 30 126 47 55 73Q4 87 8 113" />
              ))}
            </svg>
            <span className="key-card-brand"><HavenLogo size={34} /> HAVEN</span>
            <span><b>{name?.trim() || "Your key"}</b><small>{email?.trim() || "Hotel & Residences"}</small></span>
          </div>
        </div>
      </div>
    </div>
    </SetKeyCard.Provider>
  );
}
