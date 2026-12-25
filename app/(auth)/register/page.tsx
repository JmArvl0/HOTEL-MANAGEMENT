import { bookingAccountContext } from "@/components/auth/booking-account-context";
import { RegisterForm } from "@/components/auth/register-form";
import { AuthVaultShell } from "@/components/auth/auth-vault-shell";
import { safeInternalPath } from "@/lib/booking";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const callbackUrl = safeInternalPath(params.callbackUrl, "/auth/continue");
  const booking = params.booking === "1";
  return (
    <AuthVaultShell stay={booking ? await bookingAccountContext(callbackUrl) : null}>
      <RegisterForm callbackUrl={callbackUrl} booking={booking} />
    </AuthVaultShell>
  );
}
