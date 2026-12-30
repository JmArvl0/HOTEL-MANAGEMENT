import type { ReactNode } from "react";
import { AccountIndex } from "@/components/account/account-index";

export function GuestAccount({ name, section, children }: {
  name: string;
  section?: "photo" | "security" | "preferences";
  children?: ReactNode;
}) {
  return <AccountIndex name={name} role="guest" section={section} profile={children} />;
}
