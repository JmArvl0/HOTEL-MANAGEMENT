import { AuthVaultShell } from "@/components/auth/auth-vault-shell";
import { RecoverForm } from "@/components/auth/recover-form";

export default async function RecoverPage({ params }: { params: Promise<{ token: string }> }) {
  return <AuthVaultShell><RecoverForm token={(await params).token} /></AuthVaultShell>;
}
