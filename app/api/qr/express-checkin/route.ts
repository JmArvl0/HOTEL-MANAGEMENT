// Retire cached kiosk clients without processing their pass or changing a stay.
export function POST() {
  return Response.json(
    { error: "Show your Express Pass at the front desk to check in." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
