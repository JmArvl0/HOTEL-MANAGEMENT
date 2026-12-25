"use client";

import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { Nfc } from "lucide-react";
import { HavenLogo } from "@/components/ui/haven-logo";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";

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

/** The account form beside the room door. `photo` is the room behind the door. */
export function KeyCardStage({ photo, children }: { photo: string; children: ReactNode }) {
  const [card, setCard] = useState<KeyCard>({});
  const face = useRef<HTMLDivElement>(null);
  const { name, email, digits, status } = card;

  function tilt(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || !face.current) return;
    const { innerWidth, innerHeight } = window;
    face.current.style.setProperty("--tilt-x", (event.clientX / innerWidth - 0.5).toFixed(3));
    face.current.style.setProperty("--tilt-y", (event.clientY / innerHeight - 0.5).toFixed(3));
  }

  return (
    <SetKeyCard.Provider value={setCard}>
    <div className="haven-vault" data-key={status} data-code={digits === undefined ? undefined : ""} onPointerMove={tilt}>
      <div className="haven-vault__panel">{children}</div>
      <div className="key-scene" aria-hidden="true">
        <div className="key-door">
          <Image src={photo} alt="" fill sizes="(max-width: 900px) 100vw, 28vw" unoptimized={roomPhotoNeedsDirectUrl(photo)} />
          <div className="key-door-leaf"><i /></div>
        </div>
        <div className="key-reader">
          <i className="key-reader-light" />
          <span className="key-reader-digits">
            {Array.from({ length: 6 }, (_, index) => <i key={index} data-on={index < (digits ?? 0) || undefined} />)}
          </span>
          <Nfc />
        </div>
        <div className="key-card">
          <div className="key-card-face" ref={face}>
            <span className="key-card-brand"><HavenLogo size={34} /> HAVEN</span>
            <span><b>{name?.trim() || "Your key"}</b><small>{email?.trim() || "Hotel & Residences"}</small></span>
          </div>
        </div>
      </div>
    </div>
    </SetKeyCard.Provider>
  );
}
