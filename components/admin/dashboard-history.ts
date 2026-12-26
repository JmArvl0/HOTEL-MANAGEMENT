import { signOut } from "next-auth/react";

/** Leave the shared terminal on the public home page without adding a Back entry for Admin. */
export async function signOutAdmin() {
  await signOut({ callbackUrl: "/", redirect: false });
  window.location.replace("/");
}

/** Older dashboard entries can come back from the browser cache without a server request. */
export function guardDashboardHistory() {
  const hide = (event: PageTransitionEvent) => {
    // Hide the entire document, including dialogs rendered outside the dashboard.
    if (event.persisted) document.documentElement.style.display = "none";
  };
  const restore = (event: PageTransitionEvent) => {
    // Leave the snapshot hidden. The dashboard route checks the current session on reload.
    if (event.persisted) window.location.reload();
  };
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", restore);
  return () => {
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", restore);
  };
}
