import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isRetiredRole } from "@/lib/permissions";
import RetiredRoleSignOut from "./sign-out";

// Accounting was retired: its hotel duties moved to the Manager and Owner, and real
// accounting moved to the separate Finance subsystem. An existing Accounting login
// lands here instead of a staff workspace.
export default async function RoleRetiredPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  if (!isRetiredRole(session.user.role)) redirect("/manager_dashboard");
  return (
    <main
      style={{
        display: "grid",
        placeItems: "center",
        minHeight: "100dvh",
        padding: 24,
        background: "var(--color-paper)",
        color: "var(--color-ink)",
        fontFamily: "var(--font-sans)",
        textAlign: "center",
      }}
    >
      <section style={{ maxWidth: 460 }} aria-labelledby="role-retired-title">
        <h1 id="role-retired-title" style={{ fontFamily: "var(--font-display)", fontSize: "var(--font-size-xl)", margin: "0 0 12px" }}>
          This role has been retired
        </h1>
        <p style={{ color: "var(--color-muted)", lineHeight: "var(--line-height-relaxed)", margin: "0 0 24px" }}>
          The Accounting role is no longer part of the hotel system, so this account has no staff workspace.
          Contact the Owner to have your account moved to another role.
        </p>
        <RetiredRoleSignOut />
      </section>
    </main>
  );
}
