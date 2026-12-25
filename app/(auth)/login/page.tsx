import { bookingAccountContext } from "@/components/auth/booking-account-context";
import LoginForm from "@/components/auth/login-form";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { AuthVaultShell } from "@/components/auth/auth-vault-shell";
import { safeInternalPath } from "@/lib/booking";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const callbackUrl = safeInternalPath(params.callbackUrl, "/auth/continue");
  const booking = params.booking === "1";
  const notice = params.expired === "1" ? "Your session has expired. Please log in again."
    : params.recovered === "1" || params.reason === "password-changed" ? "Your password is saved. Log in with your new password." : undefined;
  const loginHref = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}${booking ? "&booking=1" : ""}`;
  return (
    <AuthVaultShell stay={booking ? await bookingAccountContext(callbackUrl) : null}>
      {params.view === "forgot-password" ? <ForgotPasswordForm loginHref={loginHref} /> : <LoginForm callbackUrl={callbackUrl} booking={booking} notice={notice} />}
    </AuthVaultShell>
  );
}
