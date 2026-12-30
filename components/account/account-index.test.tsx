// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuestAccount } from "@/components/customer/guest-account";
import { SettingsDialog } from "@/components/ui/SettingsDialog";
import { ProfileForm } from "./account-forms";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ update: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ onNavigate, prefetch, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    onNavigate?: (event: { preventDefault: () => void }) => void;
    prefetch?: boolean;
  }) => <a {...props} data-prefetch={prefetch} onClick={event => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    let blocked = false;
    onNavigate?.({ preventDefault: () => { blocked = true; } });
    if (!blocked) push(props.href);
  }} />,
}));

const defaults = { name: "Example Guest", mobile: "", address: "", nationality: "", email: "guest@example.test" };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const link = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  push.mockClear();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

it("keeps guest changes until discard is confirmed and links to the exact account page", () => {
  render(<GuestAccount name={defaults.name}><ProfileForm defaults={defaults} /></GuestAccount>);
  expect(link("Personal details").getAttribute("aria-current")).toBe("page");
  expect(link("Profile photo").getAttribute("href")).toBe("/account/settings?section=photo");
  expect(link("Sign-in security").getAttribute("href")).toBe("/account/settings?section=security");
  const field = screen.getByLabelText("Full name") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "Guest edit" } });
  fireEvent.click(link("Preferences"));
  expect(push).not.toHaveBeenCalled();
  click("Keep editing");
  expect(field.value).toBe("Guest edit");
  fireEvent.click(link("Contact Front Desk to change your email."));
  expect(push).not.toHaveBeenCalled();
  click("Keep editing");
  fireEvent.click(link("Preferences"));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Discard" }));
  expect(push).toHaveBeenCalledExactlyOnceWith("/account/settings");
});

it("updates the identity only after the server confirms a profile edit", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: { name: "Saved Guest" } })));
  render(<GuestAccount name={defaults.name}><ProfileForm defaults={defaults} /></GuestAccount>);
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Guest edit" } });
  expect(screen.getByText("Example Guest")).toBeTruthy();
  click("Save changes");
  expect(await screen.findByText("Saved Guest")).toBeTruthy();
  await screen.findByText(/Profile saved/);
  fireEvent.click(link("Preferences"));
  expect(push).toHaveBeenCalledExactlyOnceWith("/account/settings");
});

it("loads the guest password state only on demand, supports retry and keeps sound local", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({
    hasPassword: false, email: defaults.email,
  }));
  vi.stubGlobal("fetch", fetch);
  const { rerender } = render(<GuestAccount name={defaults.name} />);
  expect(fetch).not.toHaveBeenCalled();
  const sound = screen.getByRole("switch");
  fireEvent.click(sound);
  expect(sound.getAttribute("aria-checked")).toBe("false");
  expect(localStorage.getItem("haven-sound-muted")).toBe("1");
  expect(link("View inbox").getAttribute("href")).toBe("/account/notifications");
  expect(link("Personal details").getAttribute("href")).toBe("/account/profile");
  rerender(<GuestAccount name={defaults.name} section="security" />);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: "Create password" });
  expect(screen.queryByLabelText("Current password")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each(["owner", "admin", "manager", "front_desk", "maintenance", "housekeeping"])(
  "keeps %s on personal staff settings with no guest tools", role => {
    render(<SettingsDialog isOpen user={{ role, name: "Staff member" }} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "My settings" })).toBeTruthy();
    expect(screen.queryByText("Personal details")).toBeNull();
    expect(screen.queryByText("View inbox")).toBeNull();
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeTruthy();
    click("Profile photo");
    expect(screen.getByRole("button", { name: "Add photo" })).toBeTruthy();
    click("Sign-in security");
    expect(screen.getByLabelText("Current password")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: crypto.randomUUID() } });
    click("Preferences");
    click("Keep editing");
    expect((screen.getByLabelText("New password") as HTMLInputElement).value).toHaveLength(36);
    click("Preferences");
    click("Discard");
    expect(screen.queryByLabelText("New password")).toBeNull();
  }
);

it("dismisses the staff dialog without navigating when no changes are pending", async () => {
  const close = vi.fn();
  const user = { role: "manager" };
  const { rerender } = render(<SettingsDialog user={user} isOpen={false} onClose={close} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(<SettingsDialog user={user} isOpen onClose={close} />);
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(push).not.toHaveBeenCalled();
});
