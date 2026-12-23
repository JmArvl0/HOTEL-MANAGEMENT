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

it("says what is missing and moves to the field instead of doing nothing", () => {
  const onSubmit = vi.fn();
  render(<PromptDialog isOpen onClose={vi.fn()} onSubmit={onSubmit} title="Send back" label="What needs cleaning?" multiline required validation={value => value.trim() ? null : "Enter what needs cleaning."} />);
  const field = screen.getByLabelText("What needs cleaning?"), send = screen.getByRole("button", { name: "Submit" });
  send.focus(); fireEvent.click(send);
  expect(screen.getByRole("alert").textContent).toBe("Enter what needs cleaning.");
  expect(document.activeElement).toBe(field);
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "Bathroom" } }); fireEvent.click(send);
  expect(onSubmit).toHaveBeenCalledWith("Bathroom");
});

it("still refuses a number outside its limits", () => {
  const onSubmit = vi.fn();
  render(<PromptDialog isOpen onClose={vi.fn()} onSubmit={onSubmit} title="Open cash shift" label="Amount" inputType="number" min={5} required />);
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(onSubmit).not.toHaveBeenCalled();
});
