"use client";

import { PasswordOptions } from "@/components/account/password-options";
import { ProfilePhotoSettings } from "./profile-photo-settings";
import { Modal } from "./Modal";
import { ThemeToggle } from "@/components/theme-toggle";
import { SoundToggleRow } from "@/components/ui/sound-toggle";
import { PasswordForm } from "@/components/account/account-forms";

// Shared account Settings dialog for the staff shells (manager / owner /
// admin previously carried three identical inline copies). Pure presentation —
// the theme toggle and password form keep their own behavior.
export function SettingsDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Settings"
      className="account-settings-dialog"
      size="sm"
    >
      <div className="settings-body">
        <ProfilePhotoSettings />
        <div className="settings-theme-row">
          <div><b>Appearance</b><small>Switch between dark and light themes.</small></div>
          <ThemeToggle />
        </div>
        <SoundToggleRow />
        <PasswordOptions><PasswordForm /></PasswordOptions>
      </div>
    </Modal>
  );
}
