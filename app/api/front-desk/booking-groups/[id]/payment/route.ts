import { NextResponse } from "next/server";
import { z } from "zod";
import { deskPaymentFailure, deskPaymentFields, requireReference } from "@/lib/desk-payment";
import { validationBody } from "@/lib/errors";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { publicJson } from "@/lib/server-errors";

const schema = z.object(deskPaymentFields).superRefine(requireReference);

/** Records one desk payment across the rooms booked together. Every room is credited or none is. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return publicJson({ error: "Booking not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Please check the payment amount, method and reference." }), { status: 400 });
  const { amount, method, reference, idempotencyKey } = parsed.data;
  const { data, error } = await context.client.rpc("hms_collect_group_payment", {
    p_group: id, p_amount: amount, p_method: method, p_reference: method === "cash" ? null : (reference ?? ""),
    p_key: idempotencyKey, p_staff: context.actor,
  });
  return error ? deskPaymentFailure(error, method) : publicJson({ data });
}
