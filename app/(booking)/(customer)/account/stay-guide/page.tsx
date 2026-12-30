import { notFound } from "next/navigation";
import { requireCustomerSession } from "@/lib/customer-auth";
import { hotelToday } from "@/lib/booking";
import { canShowBreakfastPass } from "@/lib/breakfast-server";
import { parseBreakfast } from "@/lib/breakfast";
import { getOperationalPolicy, operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { getPublishedLocation } from "@/lib/location-content-server";
import { hotelDirections } from "@/lib/location-content";
import { supabase } from "@/lib/supabase";
import { guideSections, type GuideData, type GuideStay } from "@/lib/stay-guide";
import { FrontDeskSupport, publishedDesk } from "@/components/customer/front-desk-support";
import { StayGuide } from "@/components/customer/stay-guide";

type Params = { reservation?: string; date?: string; detail?: string };

// Read only guest-owned active stays. The guide never needs a pass code, room
// number, identity document or the financial details used by My Reservations.
async function upcoming(userId: string, today: string) {
  if (!supabase) return null;
  const { data, error } = await supabase.from("reservations")
    .select("id,status,room_type,confirmation_number,check_in,check_out,checked_out_at,early_check_in_from,late_checkout_until,breakfast_snapshot,operational_policy_snapshot")
    .eq("user_id", userId).in("status", ["checked_in", "confirmed", "checked_out"])
    .gte("check_out", today).order("check_in").order("id");
  if (error) return null;
  return (data ?? []).filter(row => {
    if (row.status !== "checked_out") return true;
    const meal = parseBreakfast(row.breakfast_snapshot);
    return row.check_out === today && meal && canShowBreakfastPass(row, today, meal.timezone, meal.end);
  });
}

async function servings(id: string) {
  if (!supabase) return null;
  const { data, error } = await supabase.from("hotel_breakfast_days")
    .select("service_date,allowance,used").eq("reservation_id", id);
  return error ? null : data;
}

export default async function StayGuidePage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await requireCustomerSession();
  const [policy, website, location, params] = await Promise.all([
    getOperationalPolicy(), getPublishedWebsiteContent(), getPublishedLocation(), searchParams,
  ]);
  const rows = await upcoming(session.user.id, hotelToday(policy.hotelTimezone)).catch(() => null);
  const selected = params.reservation ? rows?.find(row => row.id === params.reservation)
    : rows?.find(row => row.status === "checked_in") ?? rows?.[0];
  if (params.reservation && rows && !selected) notFound();

  const stays: GuideStay[] = (rows ?? []).map(row => ({
    id: row.id, status: row.status, from: row.check_in, to: row.check_out,
    room: row.room_type, reference: row.confirmation_number || "",
  }));
  const selectedStay = stays.find(stay => stay.id === selected?.id);
  const terms = selected?.operational_policy_snapshot ? operationalPolicyFromSnapshot(selected.operational_policy_snapshot) : policy;
  const today = hotelToday(terms.hotelTimezone);
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: terms.hotelTimezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  // Date changes can leave an old approval on a reservation. Never apply it to another date.
  function approvedTime(approval: string | null | undefined, date: string | undefined, standard: string) {
    if (!approval || !date) return standard;
    const instant = new Date(approval);
    return !Number.isNaN(instant.getTime()) && new Intl.DateTimeFormat("en-CA", {
      timeZone: terms.hotelTimezone, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(instant) === date ? clock.format(instant) : standard;
  }
  const meal = parseBreakfast(selected?.breakfast_snapshot);
  const days = meal && selected ? await servings(selected.id).catch(() => null) : null;
  const { content, unavailable } = website;
  const gallery = unavailable || !content.pageVisibility.gallery ? [] : hotelGalleryPhotos(content, website.images);
  const photo = (id: string) => {
    const picture = gallery.find(item => item.id === id)?.photo;
    return picture ? { src: picture.src, alt: picture.alt } : undefined;
  };
  const entry = gallery.find(item => item.id === "entrance") ?? gallery.find(item => item.categories.includes("Exterior"));
  const dining = gallery.find(item => item.categories.includes("Dining"));
  const hotel = location.content.hotel;
  const data: GuideData = {
    today, timeZone: terms.hotelTimezone,
    clock: clock.format(new Date()),
    checkIn: approvedTime(selected?.early_check_in_from, selected?.check_in, terms.checkInTime),
    checkOut: approvedTime(selected?.late_checkout_until, selected?.check_out, terms.checkOutTime), validId: terms.validIdRequired,
    due: terms.incidentalsDue, pets: policy.petsAllowed, smoking: policy.smokingAllowed,
    stayUnavailable: !rows,
    stays, stay: selectedStay && selected ? {
      ...selectedStay,
      mealUnavailable: Boolean(meal && !days?.length),
      meal: meal ? {
        venue: meal.venue, start: meal.start, end: meal.end,
        days: (days ?? []).map(row => ({
          date: row.service_date, allowance: row.allowance, used: row.used,
          eligible: canShowBreakfastPass(selected, row.service_date, meal.timezone, meal.end),
        })),
      } : undefined,
    } : null,
    dining: unavailable ? null : {
      name: content.dining.name, start: content.dining.breakfastStart, end: content.dining.breakfastEnd,
      schedule: content.dining.breakfastSchedule, description: content.dining.description,
    },
    facilities: unavailable ? [] : content.amenities.filter(item => item.enabled),
    location: hotel && !location.unavailable ? {
      name: hotel.name, address: hotel.address, notes: hotel.entrance_notes,
      demo: hotel.is_demo, directions: hotelDirections(hotel),
    } : null,
    images: {
      arrival: entry && photo(entry.id), departure: photo("evening") ?? photo("lobby"),
      directions: entry && photo(entry.id), pool: photo("pool"),
      breakfast: dining?.id === "dining"
        ? { src: "/website-samples/dining/breakfast.png", alt: "Illustrative breakfast with eggs, toast and cappuccino" }
        : dining && photo(dining.id),
    },
    demo: !unavailable && content.isDemo,
    deskHours: publishedDesk(website)?.hours,
  };
  const detail = guideSections.find(item => item === params.detail);
  return <StayGuide key={[selected?.id, today, params.date, detail].join("/")} data={data}
    initialDate={params.date} initialDetail={detail}>
    <FrontDeskSupport website={website} />
  </StayGuide>;
}
