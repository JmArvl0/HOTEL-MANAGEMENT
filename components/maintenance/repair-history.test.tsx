// @vitest-environment jsdom
import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RepairHistory } from "./repair-history";
import { RequestRepair } from "./request-repair";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("loads on expansion, shows the original issue and limits photos to authorized endpoints", async () => {
  const fetcher = vi.fn(async () => Response.json({data:[
    {id:"1", kind:"report", event:"reported", issue:"Thermostat blank display", equipment:"thermostat", priority:"high",
      at:"2026-12-02T10:30:00Z", photoUrl:"/api/maintenance/orders/MO-5/evidence?photo=1"},
    {id:"2", kind:"progress", event:"repair_photo", note:"Replaced wiring", at:"2026-12-02T12:30:00Z", photoUrl:"https://invalid.test/img"},
  ]}));
  vi.stubGlobal("fetch",fetcher);
  render(<RepairHistory orderId="MO-5" />);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Activity & photos"));
  expect(await screen.findByText("Thermostat blank display")).toBeTruthy();
  expect(screen.getByText("Replaced wiring")).toBeTruthy();
  expect(screen.getAllByRole("img")).toHaveLength(1);
  expect(screen.getByRole("img").getAttribute("alt")).toBe("Original report photo");
  expect(screen.queryByRole("button", {name:"Add photo"})).toBeNull();
});

it("offers an assigned technician a photo action and a retry after a read failure", async () => {
  vi.stubGlobal("fetch",vi.fn(async () => Response.json({error:"offline"},{status:503})));
  render(<RepairHistory orderId="MO-5" canAdd />);
  fireEvent.click(screen.getByText("Activity & photos"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button",{name:"Retry"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Add photo"})).toBeTruthy();
});

it("limits the room-impact notice to review and preserves higher pending priorities", () => {
  const props = { id:"req-4", issue:"Custom issue", repair:{equipment:"lamp",flags:[],hasPhoto:true} };
  const {rerender}=render(<RequestRepair {...props} />);
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("link").getAttribute("href")).toBe("/api/maintenance/requests/req-4/photo");
  rerender(<RequestRepair {...props} priority="high" review />);
  expect(screen.getByRole("status").textContent).toContain("Approval blocks the room");
});
