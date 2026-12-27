// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { approvalRow } from "@/lib/approval-workflow";
import { ApprovalDecision } from "./approval-decision";

afterEach(cleanup);

it("requires the guest to leave even when the approved exception permits an unpaid departure", async () => {
  const row = approvalRow({
    id: "urgent", request_type: "checkout_exception", status: "approved",
    current_room: "302", guest_name: "M. Cruz", reservation_reference: "HV-123",
    department: "front_desk", execution_status: "awaiting_execution",
  }, "front_desk", "actor");
  expect(row.command).toBe("execute");
  const save = vi.fn(async () => undefined);
  render(<ApprovalDecision task={{ row, command: "execute" }} onClose={vi.fn()} onSave={save} stale={false} />);
  const release = screen.getByRole("button", { name: "Confirm departure" });
  fireEvent.click(release);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /left room 302/ }));
  fireEvent.click(release);
  await waitFor(() => expect(save).toHaveBeenCalledWith(row.item, "execute", ""));
});
