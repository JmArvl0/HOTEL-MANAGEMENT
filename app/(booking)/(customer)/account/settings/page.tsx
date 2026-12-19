import { GuestAccount } from "@/components/customer/guest-account";
import { GuestPassword } from "@/components/account/create-password";
import { PasswordOptions } from "@/components/account/password-options";
import { SoundToggleRow } from "@/components/ui/sound-toggle";

export default function SettingsPage() {
  return (
    <GuestAccount section="settings">
      <SoundToggleRow />
      <PasswordOptions><GuestPassword /></PasswordOptions>
    </GuestAccount>
  );
}
