import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { env } from "@/lib/env";
import { supabase } from "@/lib/supabase";

type Operation = "login" | "register" | "password_reset" | "booking" | "guest_login" | "promo_code";
type IncomingHeaders = Headers | Record<string, string | string[] | undefined> | undefined;

/** The caller's address, only from the header the host sets itself. */
export function requestAddress(headers?: IncomingHeaders) {
  const read = (name: string) => headers instanceof Headers ? headers.get(name) : headers?.[name];
  const forwarded = read("x-vercel-forwarded-for") ?? (!env.isProduction ? read("x-forwarded-for") : undefined);
  const address = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return address && isIP(address) ? address : null;
}

/** `subject` is who the limit counts: an email, or for promo codes an account ID or a visitor's address. */
export async function authRequestBudget(operation: Operation, subject: string, headers?: IncomingHeaders) {
  if (!supabase || !env.authSecret) return "unavailable";
  const address = requestAddress(headers);
  const digest = (value: string) => createHmac("sha256", env.authSecret).update(value).digest("hex");
  const { data, error } = await supabase.rpc("consume_auth_request_budget", {
    p_operation: operation, p_subject: digest(subject.trim().toLowerCase()),
    p_network: address ? digest(address) : null,
  });
  return error ? "unavailable" : data === true ? "allowed" : "limited";
}
