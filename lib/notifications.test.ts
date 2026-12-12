// Event-sourced notifications + guest email — the side-channel contract.
//
// The rule under test: a notification or email failure can NEVER surface as an
// error to the business action that triggered it, and no email content ever
// leaks the SMTP credentials or recipient errors into responses.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeDb } from "@/lib/fake-supabase";

const fake = vi.hoisted(() => ({ db: {} as Record<string, Record<string, unknown>[]> }));
vi.mock("@/lib/guest-email-delivery", () => ({
  deliverGuestEmail: async (_key: string, message: { to: string; subject: string; html: string }) => {
    const { sendEmail } = await import("@/lib/email");
    return (await sendEmail(message)).ok ? "sent" : "error";
  },
}));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase: make } = await import("@/lib/fake-supabase");
  return { supabase: make(fake.db as FakeDb) };
});
const sendMail = vi.hoisted(() => vi.fn());
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

const { recordNotification, getCustomerNotifications, countUnreadNotifications, markAllNotificationsRead, notifyWithOptionalEmail } = await import("@/lib/notifications");
const { sendEmail, emailConfigured, guestEmailHtml } = await import("@/lib/email");

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

const resetDb = () => {
  for (const key of Object.keys(fake.db)) delete fake.db[key];
};

const cleanEnv = () => {
  for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"]) vi.stubEnv(name, "");
  sendMail.mockReset();
};
const configure = () => {
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_USER", "noreply@haven.example");
  vi.stubEnv("SMTP_PASSWORD", "fixture-only");
  vi.stubEnv("SMTP_FROM", "Haven <noreply@haven.example>");
  sendMail.mockImplementation(async ({ to }) => ({ accepted: [to], messageId: "fixture-receipt" }));
};
afterEach(() => { vi.unstubAllEnvs(); });

describe("recordNotification", () => {
  beforeEach(() => {
    resetDb();
    cleanEnv();
  });

  it("inserts one row per guest-facing event", async () => {
    await recordNotification({ userId: A, type: "reservation_confirmed", title: "Reservation confirmed", detail: "Deluxe King — HVN-1", href: "/my-reservations/1" });
    expect(fake.db.notifications).toHaveLength(1);
    expect(fake.db.notifications[0]).toMatchObject({ user_id: A, type: "reservation_confirmed", title: "Reservation confirmed" });
  });

  it("never throws when the insert fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.db.notifications = Object.create(null); // poisoned table
    await expect(
      recordNotification({ userId: A, type: "payment_link", title: "t" })
    ).resolves.toBeUndefined();
    error.mockRestore();
  });

  it("scopes reads to the requesting user, newest first", async () => {
    await recordNotification({ userId: A, type: "payment_link", title: "first" });
    fake.db.notifications[0].created_at = "2026-09-01T00:00:00Z";
    await recordNotification({ userId: B, type: "payment_link", title: "bravo" });
    await recordNotification({ userId: A, type: "reservation_confirmed", title: "second" });
    fake.db.notifications[2].created_at = "2026-09-02T00:00:00Z";
    const rows = await getCustomerNotifications(A);
    expect(rows.map((row) => row.title)).toEqual(["second", "first"]);
    expect(JSON.stringify(rows)).not.toContain("bravo");
  });

  it("pages with offset for Load-more without overlapping the first window", async () => {
    for (let index = 0; index < 6; index += 1) {
      await recordNotification({ userId: A, type: "payment_link", title: `row-${index}` });
      fake.db.notifications[fake.db.notifications.length - 1].created_at = `2026-09-0${index + 1}T00:00:00Z`;
    }
    const firstPage = await getCustomerNotifications(A, 4);
    const secondPage = await getCustomerNotifications(A, 4, 4);
    expect(firstPage.map((row) => row.title)).toEqual(["row-5", "row-4", "row-3", "row-2"]);
    expect(secondPage.map((row) => row.title)).toEqual(["row-1", "row-0"]);
  });

  it("counts unread as rows without read_at", async () => {
    await recordNotification({ userId: A, type: "payment_link", title: "a" });
    await recordNotification({ userId: A, type: "payment_link", title: "b" });
    fake.db.notifications[0].read_at = "2026-09-01T00:00:00Z";
    expect(await countUnreadNotifications(A)).toBe(1);
    expect(await countUnreadNotifications(B)).toBe(0);
  });

  it("marks every unread notification for only the requesting customer", async () => {
    await recordNotification({ userId: A, type: "payment_link", title: "a" });
    await recordNotification({ userId: A, type: "payment_link", title: "b" });
    await recordNotification({ userId: B, type: "payment_link", title: "private" });
    await markAllNotificationsRead(A);
    expect(await countUnreadNotifications(A)).toBe(0);
    expect(await countUnreadNotifications(B)).toBe(1);
  });
});

describe("notifyWithOptionalEmail", () => {
  beforeEach(() => {
    resetDb();
    cleanEnv();
  });

  it("records the notification but sends no email when unconfigured", async () => {
    await notifyWithOptionalEmail({ userId: A, type: "deposit_verified", title: "t" }, "guest@example.test", { subject: "s", heading: "h", bodyHtml: "<p>b</p>" });
    expect(fake.db.notifications).toHaveLength(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends the email copy when configured, and skips silently without an address", async () => {
    configure();
    await notifyWithOptionalEmail({ userId: A, type: "deposit_rejected", title: "t" }, "guest@example.test", { subject: "s", heading: "h", bodyHtml: "<p>b</p>" });
    expect(fake.db.notifications).toHaveLength(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const body = sendMail.mock.calls[0][0];
    expect(body.to).toBe("guest@example.test");
    expect(body.subject).toBe("s");
    await notifyWithOptionalEmail({ userId: A, type: "deposit_rejected", title: "t2" }, null, { subject: "s", heading: "h", bodyHtml: "" });
    expect(sendMail).toHaveBeenCalledTimes(1); // no address, no call
  });

  it("never throws when the provider call fails", async () => {
    configure();
    sendMail.mockRejectedValue(new Error("failed"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      notifyWithOptionalEmail({ userId: A, type: "stay_payment_verified", title: "t" }, "guest@example.test", { subject: "s", heading: "h", bodyHtml: "" })
    ).resolves.toBeUndefined();
    expect(fake.db.notifications).toHaveLength(1); // in-app row still recorded
    error.mockRestore();
  });
});

describe("sendEmail (lib/email)", () => {
  beforeEach(() => {
    cleanEnv();
  });

  it("is unconfigured without SMTP settings and makes no network call", async () => {
    expect(emailConfigured()).toBe(false);
    const result = await sendEmail({ to: "x@example.test", subject: "s", html: "" });
    expect(result).toMatchObject({ ok: false, reason: "unconfigured" });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("refuses a blank recipient without calling the provider", async () => {
    configure();
    const result = await sendEmail({ to: "  ", subject: "s", html: "" });
    expect(result).toMatchObject({ ok: false, reason: "failed" });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("uses the configured sender, decodes receipt attachments and returns the SMTP message ID", async () => {
    configure();
    const message = { to: "x@example.test", subject: "s", html: "<p>Hello</p>", idempotencyKey: "booking-confirmation:1",
      attachments: [{ filename: "receipt.pdf", content: "JVBERg==" }] };
    const result = await sendEmail(message);
    expect(result).toEqual({ ok: true, providerId: "fixture-receipt" });
    const body = sendMail.mock.calls[0][0];
    expect(body.from).toBe("Haven <noreply@haven.example>");
    expect(body.attachments).toEqual([{ filename: "receipt.pdf", content: Buffer.from("%PDF") }]);
    expect(body.messageId).toMatch(/^<[a-f0-9]{64}@haven\.example>$/);
    await sendEmail(message);
    expect(sendMail.mock.calls[1][0].messageId).toEqual(body.messageId);
    expect(JSON.stringify(result)).not.toContain(process.env.SMTP_PASSWORD);
  });

  it("rejects multiple addresses and header injection before sending", async () => {
    configure();
    for (const to of ["a@example.test,b@example.test", "a@example.test\r\nBcc: b@example.test"]) {
      expect(await sendEmail({ to, subject: "s", html: "" })).toMatchObject({ ok: false, reason: "failed" });
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("requires SMTP acceptance and a message ID and keeps connection errors private", async () => {
    configure();
    const message = { to: "x@example.test", subject: "s", html: "" };
    sendMail.mockResolvedValueOnce({ accepted: [], messageId: "rejected" });
    expect(await sendEmail(message)).toMatchObject({ ok: false, reason: "failed" });
    sendMail.mockResolvedValueOnce({ accepted: [message.to] });
    expect(await sendEmail(message)).toMatchObject({ ok: false, reason: "failed" });
    sendMail.mockRejectedValueOnce(new Error("private connection details"));
    expect(await sendEmail(message)).toEqual({ ok: false, reason: "failed", message: "Email delivery request failed." });
  });

  it("escapes nothing by itself but wraps the body in the branded envelope", () => {
    const html = guestEmailHtml("Heading", "<p>Body</p>");
    expect(html).toContain("HAVEN");
    expect(html).toContain("HOTEL &amp; RESIDENCES");
    expect(html).toContain("<p>Body</p>");
  });
});
