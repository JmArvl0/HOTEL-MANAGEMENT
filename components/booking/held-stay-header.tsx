import { ArrowDown } from "lucide-react";
import { HoldCountdown } from "./hold-countdown";
import "./held-stay.css";

export function HeldStayHeader({ title, expiresAt, recoveryUrl, roomType, roomNumber }: {
  title: string;
  expiresAt: string;
  recoveryUrl: string;
  roomType: string;
  roomNumber?: string | null;
}) {
  return (
    <header className="held-stay-header">
      <h1>{title}</h1>
      <HoldCountdown expiresAt={expiresAt} recoveryUrl={recoveryUrl} />
      <a className="held-stay-jump" href="#stay-summary">
        <span>{roomType}{roomNumber && ` · Room ${roomNumber}`}</span>{" "}
        <span>View stay <ArrowDown size={15} aria-hidden="true" /></span>
      </a>
    </header>
  );
}
