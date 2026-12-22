"use client";

import { useCallback, useRef } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";

export type StockChange = { itemId: string; kind: "issue" | "count"; quantity: number; expectedUpdated: string | null; reason: string; reference: string };

/** Saves one stock change. An unchanged retry reuses its key, so a lost reply can never deduct twice. */
export function useStockMovement() {
  const keys = useRef(new Map<string, string>());
  return useCallback(async (change: StockChange): Promise<number> => {
    const signature = JSON.stringify(change);
    const idempotencyKey = keys.current.get(signature) ?? crypto.randomUUID();
    keys.current.set(signature, idempotencyKey);
    const response = await fetchPublic("/api/inventory/movements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...change, idempotencyKey }) });
    const body = await readResponse(response);
    if (!response.ok) throw new Error(body.error);
    keys.current.delete(signature);
    return Number(body.data?.quantity);
  }, []);
}
