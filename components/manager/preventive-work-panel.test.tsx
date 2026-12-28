// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PreventiveWorkPanel from "./preventive-work-panel";

const links = [
  { order_id: "WO-42", assetName: "Aircon", serviced_at: null, order: { assigned_user_id: "tech", status: "completed" } },
  { order_id: "WO-43", assetName: "Water heater", serviced_at: null, order: { assigned_user_id: "other", status: "completed" } },
  { order_id: "WO-44", assetName: "Faucet", serviced_at: "2026-09-10", order: { assigned_user_id: "tech", status: "completed" } },
  { order_id: "WO-45", assetName: "Shower", serviced_at: null, order: { assigned_user_id: "tech", status: "in_progress" } },
];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([["maintenance",1],["manager",2]] as const)("shows equipment and the permitted service actions for %s", async (role,total) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({data:{links}})));
  const page = render(<PreventiveWorkPanel role={role} actorId="tech" />);
  const buttons = await screen.findAllByRole("button", {name:"Record linked service"});
  expect(buttons).toHaveLength(total);
  expect(page.container.querySelector('[data-equipment="air"]')).toBeTruthy();
  expect(screen.getByText("WO-42",{exact:false}).closest("details")?.open).toBe(false);
  fireEvent.click(buttons[0]);
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByRole("heading",{name:"Aircon"})).toBeTruthy();
  expect(dialog.getByRole("button",{name:"Save service"})).toBeTruthy();
});
