/** Today at the hotel, as the staff top bar shows it. */
export function HotelDate() {
  return <small suppressHydrationWarning>
    {new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" }).format(new Date())}
  </small>;
}
