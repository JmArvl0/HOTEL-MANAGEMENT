// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingPageFrame } from "@/components/booking/booking-page-frame";

vi.mock("next/navigation", () => ({
  usePathname: () => "/booking/review/hold-token",
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

afterEach(cleanup);

describe("BookingPageFrame", () => {
  it("offers visitors sign-in with their booking return path on Guest details", () => {
    const href = "/login?booking=1&callbackUrl=%2Fbooking%2Fdetails%3FroomId%3DRM-305";
    render(<BookingPageFrame session={null} signInHref={href}><h1>Guest details</h1></BookingPageFrame>);
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(href);
    expect(screen.queryByRole("link", { name: /My account/ })).toBeNull();
  });

  it("places a go back control directly after the breadcrumb, labelled by the previous step", () => {
    render(
      <BookingPageFrame
        session={null}
        step="Review"
        breadcrumb={[
          { label: "Find a Room", href: "/account/find-room" },
          { label: "Review", current: true },
        ]}
      >
        <div>Review content</div>
      </BookingPageFrame>,
    );

    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    const goBack = screen.getByRole("button", { name: "Back to Find a Room" });
    expect(breadcrumb.nextElementSibling).toBe(goBack);
    // Styled as a button by the flow skin in guest-booking.css.
    expect(goBack.className).toBe("booking-back booking-back--flow");
  });
});
