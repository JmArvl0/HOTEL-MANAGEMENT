// The proof never appears in a URL, JSON response, or client-side storage.
export const guestResetCookie = {
  name: "haven-guest-reset",
  path: "/api/password-reset/complete",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 10 * 60,
} as const;
