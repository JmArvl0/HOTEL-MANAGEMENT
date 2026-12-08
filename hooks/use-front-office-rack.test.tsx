// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { useFrontOfficeRack } from "./use-front-office-rack";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("useFrontOfficeRack", () => {
  it("does not request room data for a booking role without room access", async () => {
    const fetchRack = vi.fn(async () => Response.json({ data: { from: "2026-12-08", days: 7, rooms: [], reservations: [] } }));
    vi.stubGlobal("fetch", fetchRack);
    const view = renderHook(({ enabled }) => useFrontOfficeRack(enabled), { initialProps: { enabled: false } });
    expect(fetchRack).not.toHaveBeenCalled();
    view.rerender({ enabled: true });
    await waitFor(() => expect(fetchRack).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/rack\?/), expect.any(Object)));
  });
});
