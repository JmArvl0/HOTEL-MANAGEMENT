"use client";

import { signOut } from "next-auth/react";

export default function RetiredRoleSignOut() {
  return <button type="button" className="btn btn-accent" onClick={() => void signOut({ callbackUrl: "/login" })}>Sign out</button>;
}
