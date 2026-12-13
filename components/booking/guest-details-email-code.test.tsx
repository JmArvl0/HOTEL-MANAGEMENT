// @vitest-environment jsdom
// Booking without an account: details, then an emailed code, then the same room hold as a signed-in guest.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GuestDetailsForm } from "./guest-details-form";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const defaults = { firstName: "Ava", lastName: "Guest", email: "ava@example.invalid", mobile: "+639171234567", address: "Sample address" };
const summary = { roomType: "King", checkIn: "2026-12-20", checkOut: "2026-12-22", guests: 2, nights: 2, rate: 100, total: 200, photos: [] };
const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
type Reply = { status?: number; body: object };
let replies: Record<string, Reply[]>;
let calls: { url: string; body: Record<string, unknown> }[];

beforeEach(() => {
  push.mockClear();
  calls = [];
  replies = {
    "/api/booking/email-code": [{ body: { challengeId: "challenge-1", expiresAt: later(300), resendAvailableAt: later(60) } }],
    "/api/booking/email-code/verify": [{ body: { ok: true } }],
    "/api/booking/holds": [{ status: 201, body: { token: "hold-token" } }],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const queue = replies[url];
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    return Response.json(reply.body, { status: reply.status ?? 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const open = (verifyEmail = true) => render(<GuestDetailsForm roomType="King" checkIn="2026-12-20" checkOut="2026-12-22" guests={2}
  checkInFrom="2:00 PM" defaults={defaults} initialArrival="15:00" summary={summary} intro={<h1>Tell us about your stay.</h1>} verifyEmail={verifyEmail} />);
const details = () => document.querySelector<HTMLFormElement>('form:not(.booking-email-code)')!;
const step = () => document.querySelector(".booking-progress [aria-current=step]")?.textContent;
const urls = () => calls.map(call => call.url.replace("/api/booking/", ""));
async function reachCode() {
  open();
  fireEvent.submit(details());
  return await screen.findByLabelText("6-digit code") as HTMLInputElement;
}
const confirm = (input: HTMLInputElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: /Confirm and hold room/ }));
};

describe("booking without an account", () => {
  it("emails a code, verifies it, then holds the room with the same details", async () => {
    open();
    expect(step()).toContain("Guest details");
    expect(screen.getAllByRole("listitem").filter(item => item.closest(".booking-progress")).map(item => item.textContent)).toEqual(["1Select room", "2Guest details", "3Verify email", "4Deposit"]);
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    const input = await screen.findByLabelText("6-digit code") as HTMLInputElement;
    expect(step()).toContain("Verify email");
    expect(details().hidden).toBe(true);
    expect(screen.getByText("ava@example.invalid")).toBeTruthy();
    expect(input.autocomplete).toBe("one-time-code");
    expect(urls()).toEqual(["email-code"]);

    confirm(input, "123 456");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/booking/review/hold-token"));
    expect(urls()).toEqual(["email-code", "email-code/verify", "holds"]);
    expect(calls[1].body).toEqual({ challengeId: "challenge-1", code: "123456", firstName: "Ava", lastName: "Guest", mobile: "+639171234567" });
    expect(calls[2].body).toMatchObject({ ...calls[0].body, attemptId: expect.any(String) });
  });

  it("keeps the guest on the code after a wrong one and holds nothing", async () => {
    replies["/api/booking/email-code/verify"] = [{ status: 401, body: { error: "The verification code is incorrect.", code: "CODE_INCORRECT" } }, { body: { ok: true } }];
    const input = await reachCode();
    confirm(input, "000000");
    expect((await screen.findByRole("alert")).textContent).toBe("The verification code is incorrect.");
    expect(input.getAttribute("aria-describedby")).toContain("booking-email-code-error");
    expect(urls()).not.toContain("holds");
    confirm(input, "123456");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/booking/review/hold-token"));
  });

  it("offers a new code at once when the old one has expired", async () => {
    replies["/api/booking/email-code/verify"] = [{ status: 401, body: { error: "This verification code has expired. Request a new code.", code: "CODE_SPENT" } }, { body: { ok: true } }];
    replies["/api/booking/email-code"].push({ body: { challengeId: "challenge-2", expiresAt: later(300), resendAvailableAt: later(60) } });
    const input = await reachCode();
    expect((screen.getByRole("button", { name: /Send a new code in/ }) as HTMLButtonElement).disabled).toBe(true);
    confirm(input, "123456");
    await screen.findByText("This verification code has expired. Request a new code.");
    fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));
    await screen.findByText("New code sent. Use the latest email.");
    confirm(input, "654321");
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(calls.filter(call => call.url.endsWith("/verify")).at(-1)!.body.challengeId).toBe("challenge-2");
  });

  it("returns to the filled form without sending another email", async () => {
    await reachCode();
    fireEvent.click(screen.getByRole("button", { name: "Change my details" }));
    expect(details().hidden).toBe(false);
    expect((screen.getByLabelText("Address") as HTMLInputElement).value).toBe("Sample address");
    fireEvent.submit(details());
    await screen.findByLabelText("6-digit code");
    expect(urls()).toEqual(["email-code"]);

    fireEvent.click(screen.getByRole("button", { name: "Change my details" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.invalid" } });
    fireEvent.submit(details());
    await screen.findByText("new@example.invalid");
    expect(urls()).toEqual(["email-code", "email-code"]);
  });

  it("shows form problems before any code step", async () => {
    replies["/api/booking/email-code"] = [{ status: 400, body: { error: "Check your guest details.", fields: { address: "Provide your home address." } } }];
    open();
    fireEvent.submit(details());
    await screen.findByText("Please check the highlighted details.");
    expect(screen.getByLabelText(/Address/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByLabelText("6-digit code")).toBeNull();
  });

  it("goes back to the form if the room was taken, without asking for another code", async () => {
    replies["/api/booking/holds"] = [{ status: 409, body: { error: "This room is no longer available for your selected dates. Please choose another room.", code: "EXACT_ROOM_UNAVAILABLE" } }, { status: 201, body: { token: "hold-token" } }];
    confirm(await reachCode(), "123456");
    await screen.findByText("This room is no longer available for your selected dates. Please choose another room.");
    expect(details().hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Review booking" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(urls()).toEqual(["email-code", "email-code/verify", "holds", "holds"]);
  });
});

describe("booking while signed in", () => {
  it("holds the room directly and shows no email step", async () => {
    open(false);
    expect(document.querySelector(".booking-progress")!.textContent).not.toContain("Verify email");
    fireEvent.click(screen.getByRole("button", { name: "Review booking" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/booking/review/hold-token"));
    expect(urls()).toEqual(["holds"]);
  });
});
