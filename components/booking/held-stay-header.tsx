import { ArrowDown } from "lucide-react";
import { HoldCountdown } from "./hold-countdown";
import "./held-stay.css";

export function HeldStayHeader({ title, expiresAt, recoveryUrl, text, roomType, roomNumber }: {
  title: string;
  expiresAt: string;
  recoveryUrl: string;
  /** One line under the title. */
  text?: string;
  /** Shows a link to the stay card on small screens. */
  roomType?: string;
  roomNumber?: string | null;
}) {
  return (
    <header className="held-stay-header">
      <h1>{title}</h1>
      <HoldCountdown expiresAt={expiresAt} recoveryUrl={recoveryUrl} />
      {text && <p>{text}</p>}
      {roomType && <a className="held-stay-jump" href="#stay-summary">
        <span>{roomType}{roomNumber && ` · Room ${roomNumber}`}</span>{" "}
        <span>View stay <ArrowDown size={15} aria-hidden="true" /></span>
      </a>}
    </header>
  );
}
