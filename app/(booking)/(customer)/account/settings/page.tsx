import { ProfilePhotoSettings } from "@/components/ui/profile-photo-settings";
import { GuestAccount } from "@/components/customer/guest-account";
import { GuestPassword } from "@/components/account/create-password";
import { PasswordOptions } from "@/components/account/password-options";
import { SoundToggleRow } from "@/components/ui/sound-toggle";

export default function SettingsPage() {
  return (
    <GuestAccount section="settings">
      <section className="customer-profile-card guest-photo" aria-label="Profile photo">
        <ProfilePhotoSettings />
      </section>
      <section className="customer-profile-card guest-security" aria-labelledby="signin-heading">
        <h2 id="signin-heading">Sign-in security</h2>
        <PasswordOptions><GuestPassword guestPage /></PasswordOptions>
      </section>
      <section className="customer-profile-card guest-notifications" aria-labelledby="notifications-heading">
        <h2 id="notifications-heading">Notifications</h2>
        <SoundToggleRow />
      </section>
    </GuestAccount>
  );
}
