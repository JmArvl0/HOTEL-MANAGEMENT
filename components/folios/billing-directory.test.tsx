// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BillingDirectory, billState, overviewOf, type BillRow } from "./billing-directory";
import { BillingOverview } from "./billing-overview";

afterEach(cleanup);

function stay(guest: string, fields: Partial<BillRow> = {}): BillRow {
  return { id: guest, guest, reservationId: "stay-" + guest, room: "304", when: "today", due: 0, credit: 0, ...fields };
}

describe("Billing overview", () => {
  it("counts centavos by departure, separating guest credit and future charges from money to collect", () => {
    const summary = overviewOf([
      stay("Ada", { due: 0.1 }), stay("Ben", { due: 0.2 }), stay("Cara", { when: "tomorrow", due: 280.45 }),
      stay("Drew", { when: "later", due: 70 }), stay("Emma", { when: "left", due: 190 }),
      stay("Faye", { when: "closed", closed: true, due: 30.05 }), stay("Gio", { when: "closed", closed: true }),
      stay("Hana", { when: "upcoming", due: 12000 }), stay("Ian", { credit: 7.95 }),
      stay("Jess", { when: "upcoming", credit: 80.15 }), stay("Kaia"),
    ]);
    expect(summary).toEqual({
      count: 11, amount: 570.8, credit: 88.1, settled: 1,
      breakdown: [
        { label: "Today", amount: 0.3 }, { label: "Tomorrow", amount: 280.45 },
        { label: "Later", amount: 70 }, { label: "Past stays", amount: 220.05 },
      ],
    });
  });

  it("keeps an unknown future payment out of collections and marks the credit total unavailable", () => {
    const future = stay("Ada", { when: "upcoming", credit: null, due: null });
    expect(billState(future)).toBe("review");
    expect(overviewOf([future, stay("Ben", { due: 359.4 })])).toMatchObject({
      count: 2, amount: 359.4, credit: null, settled: 0,
    });
  });

  it("retains the past-stay breakdown when the only past balance is unknown", () => {
    const summary = overviewOf([stay("Ada", { due: 300 }), stay("Bea", { when: "left", due: null })]);
    expect(summary.amount).toBeNull();
    expect(summary.breakdown).toContainEqual({ label: "Past stays", amount: null });
  });

  it("does not present a partial sum as the total when one in-house balance is missing", () => {
    const summary = overviewOf([
      stay("Ada", { due: 300 }), stay("Ben", { due: null }), stay("Cara", { when: "tomorrow", due: 600.75 }),
    ]);
    expect(summary).toMatchObject({ amount: null, settled: 0, credit: null });
    render(<BillingOverview {...summary} />);
    const overview = within(screen.getByRole("region", { name: "Financial overview" }));
    expect(overview.getAllByText("Unavailable")).toHaveLength(2);
    expect(overview.getByText("Today").parentElement?.textContent).toContain("—");
    expect(overview.getByText("Tomorrow").parentElement?.textContent).toContain("₱600.75");
    expect(overview.queryByText("₱300")).toBeNull();
  });

  it("labels the guest's paid amount separately from credit and hides absent credit", () => {
    render(<BillingOverview guest amount={0} paid={1325.1} count={1} settled={1} />);
    expect(screen.getByText("Outstanding").nextElementSibling?.textContent).toBe("₱0.00");
    expect(screen.getByText("Paid to date").nextElementSibling?.textContent).toBe("₱1,325.10");
    expect(screen.queryByText("Credit")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

const rows = [
  stay("Bea", { when: "tomorrow", due: 800, corrected: true, confirmation: "HVN-B2" }),
  stay("Aya", { when: "later", credit: 100, room: null }),
  stay("Zoe", { due: 60 }), stay("Cam", { when: "left" }),
];
function show(records = rows) {
  render(<BillingDirectory rows={records} scope="All guest bills">
    {row => <h2>{row.guest}</h2>}
  </BillingDirectory>);
}
const selected = () => within(screen.getByRole("region", { name: "Selected folio" })).getByRole("heading").textContent;
const rail = () => within(screen.getByRole("group", { name: "Folio filters" }));

describe("Billing directory", () => {
  it("does not imply zero due or hide the missing balance behind an arrival warning", () => {
    show([stay("Bea", { when: "upcoming", due: 0, credit: null, missed: true })]);
    const row = screen.getByRole("button", { name: /Bea.*Unavailable/ });
    expect(row.textContent).toContain("—");
    expect(row.textContent).not.toContain("₱0");
    expect(rail().getByRole("button", { name: /Review.*1/ })).toBeTruthy();
  });

  it("starts at today's departure, supports amount and name sorting, and retains an explicit selection", () => {
    show();
    const order = screen.getByLabelText("Sort folios");
    expect(selected()).toBe("Zoe");
    fireEvent.change(order, { target: { value: "due" } });
    expect(selected()).toBe("Bea");
    fireEvent.change(order, { target: { value: "name" } });
    expect(selected()).toBe("Aya");
    fireEvent.click(screen.getByRole("button", { name: /Cam.*Settled/ }));
    fireEvent.change(order, { target: { value: "date" } });
    expect(selected()).toBe("Cam");
  });

  it("keeps corrections searchable and clears both search and date for an overview shortcut", () => {
    show();
    const query = screen.getByRole("searchbox");
    const timing = screen.getByLabelText("Stay timing");
    fireEvent.change(query, { target: { value: " hvn-b2 " } });
    fireEvent.change(timing, { target: { value: "tomorrow" } });
    expect(rail().getByRole("button", { name: /Balance due.*1/ })).toBeTruthy();
    fireEvent.click(rail().getByRole("button", { name: /Corrected.*1/ }));
    expect(selected()).toBe("Bea");
    fireEvent.click(screen.getByRole("button", { name: /Guest credit.*₱100.00/ }));
    expect(screen.getByDisplayValue("All dates")).toBe(timing);
    expect((query as HTMLInputElement).value).toBe("");
    expect(selected()).toBe("Aya");
    fireEvent.change(query, { target: { value: "missing" } });
    expect(screen.queryByRole("region", { name: "Selected folio" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("4 folios")).toBeTruthy();
  });

  it("moves by keyboard across the rail and returns from the inspector to the same row", async () => {
    show();
    fireEvent.keyDown(rail().getByRole("button", { name: /All/ }), { key: "End" });
    expect(selected()).toBe("Bea");
    expect(document.activeElement).toBe(rail().getByRole("button", { name: /Corrected/ }));
    const row = screen.getByRole("button", { name: /Bea.*Balance due/ });
    fireEvent.click(row, { detail: 0 });
    const back = screen.getByRole("button", { name: "Back to folios" });
    await waitFor(() => expect(document.activeElement).toBe(back));
    fireEvent.keyDown(back, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("calculates balances and finds guests beyond the first batch", () => {
    show(Array.from({ length: 26 }, (_, index) => stay("Guest " + index, { due: 1 })));
    expect(screen.getByRole("button", { name: /To collect.*₱26.00/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Guest 25/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Guest 25" } });
    expect(selected()).toBe("Guest 25");
  });
});
