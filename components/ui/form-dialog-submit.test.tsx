// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useActionDialogs, type AskFormData } from "./action-dialogs";

afterEach(cleanup);

function Harness({ submit, done }: { submit: (data: AskFormData) => Promise<string | void>; done: (data: AskFormData | null) => void }) {
  const dialogs = useActionDialogs();
  return <><button onClick={() => void dialogs.askForm({ title: "Post charge", fields: [{ key: "description", label: "Charge", type: "text" }], submitText: "Post", submit }).then(done)}>Open</button>{dialogs.view}</>;
}

it("keeps the form and what was typed until the save is confirmed", async () => {
  let finish!: (message?: string) => void;
  const submit = vi.fn(() => new Promise<string | void>(resolve => { finish = resolve; }));
  const done = vi.fn();
  render(<Harness submit={submit} done={done} />);
  fireEvent.click(screen.getByText("Open"));
  fireEvent.change(screen.getByLabelText("Charge"), { target: { value: "Mini bar" } });
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await waitFor(() => expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true));
  fireEvent.keyDown(document, { key: "Escape" });
  finish("We couldn't confirm the charge.");
  expect((await screen.findByRole("alert")).textContent).toBe("We couldn't confirm the charge.");
  expect(screen.getByDisplayValue("Mini bar")).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  finish();
  await waitFor(() => expect(done).toHaveBeenCalledWith({ description: "Mini bar" }));
  expect(screen.queryByLabelText("Charge")).toBeNull();
});

it("does not close a dialog that opens right after a saved form", async () => {
  function Chain() {
    const dialogs = useActionDialogs();
    const run = async () => {
      await dialogs.askForm({ title: "First", fields: [{ key: "a", label: "A", type: "text" }], submitText: "Save first" });
      await dialogs.askConfirm({ title: "Second", message: "Still here" });
    };
    return <><button onClick={() => void run()}>Open</button>{dialogs.view}</>;
  }
  render(<Chain />);
  fireEvent.click(screen.getByText("Open"));
  fireEvent.click(screen.getByRole("button", { name: "Save first" }));
  await screen.findByText("Still here");
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(screen.getByText("Still here")).toBeTruthy();
});
