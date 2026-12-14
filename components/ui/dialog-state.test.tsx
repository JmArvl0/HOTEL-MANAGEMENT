// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PromptDialog } from "./Modal";

afterEach(cleanup);

it("preserves edits while open and restores the default on reopening", () => {
  const props = { title: "Room note", onSubmit: vi.fn(), onClose: vi.fn(), defaultValue: "Welcome" };
  const { rerender } = render(<PromptDialog {...props} isOpen />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Edited" } });
  rerender(<PromptDialog {...props} isOpen message="Room 12" />);
  expect(screen.getByDisplayValue("Edited")).toBeTruthy();
  rerender(<PromptDialog {...props} isOpen={false} />);
  expect(screen.queryByRole("textbox")).toBeNull();
  rerender(<PromptDialog {...props} isOpen />);
  expect(screen.getByDisplayValue("Welcome")).toBeTruthy();
});
