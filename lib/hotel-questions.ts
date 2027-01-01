import type { WebsiteContent } from "./website-content";
import { publicCancellationSummary, publicDepositLabel, publicHotelTime, type PublicBookingInformation } from "./public-booking-information";

/** Keep public FAQ copy and the order of the homepage shortcuts in sync. */
export function hotelQuestions(content: WebsiteContent, information: PublicBookingInformation) {
  const p = information.operations, d = information.deposit;
  return [
    ["What are the check-in and check-out times?", `Check-in is from ${publicHotelTime(p.checkInTime)}; checkout is by ${publicHotelTime(p.checkOutTime)} (${p.hotelTimezone}). Early arrival and late departure require confirmation and may carry a charge.`],
    ["Is breakfast included?", content.dining.breakfastIncluded ? `Breakfast is included. Served at ${content.dining.name}, ${publicHotelTime(content.dining.breakfastStart)}–${publicHotelTime(content.dining.breakfastEnd)}.` : `Breakfast is optional at ₱${content.dining.breakfastPrice.toLocaleString("en-PH")} per person, per breakfast. Served at ${content.dining.name}, ${publicHotelTime(content.dining.breakfastStart)}–${publicHotelTime(content.dining.breakfastEnd)}.`],
    ["Can children stay, or can we request an extra bed?", content.isDemo ? "Choose a room that accommodates everyone in your party. Confirm any extra bed or cot requirements before booking." : `${content.family.summary} ${content.family.extraBeds}`],
    ["Can the hotel accommodate my access needs?", content.isDemo ? "Confirm the room layout and assistance you need before reserving." : content.accessibility.summary],
    ["How is my reservation confirmed?", `Choose a room type and room number, then submit guest details to begin a ${d.holdMinutes}-minute hold. Follow the displayed ${publicDepositLabel(d)} deposit instructions. Confirmation follows verification; selecting a room alone does not hold it.`],
    ["What are the cancellation terms?", publicCancellationSummary(p)],
    ["What should I bring for check-in?", `${p.validIdRequired ? "Bring a valid government-issued ID and your reservation details. " : "Bring your reservation details. "}The lead guest must be at least ${p.minimumBookingAge}. ${d.remainingBalanceDue}.`],
    ["Are pets or smoking allowed?", `${p.petsAllowed ? "Contact Front Desk to confirm the pet arrangements before booking." : "Pets are not permitted under the current hotel policy; ask Front Desk about assistance-animal arrangements."} ${p.smokingAllowed ? "Contact Front Desk for the designated smoking arrangements." : "Guest rooms and indoor shared spaces are smoke-free."}`],
    ...content.customFaq.map(item => [item.question, item.answer]),
  ];
}
