import { expect, it } from "vitest";
import { whatMoreBuys, type Room } from "./room-compare";

const room = (beds: string, amenities: string[], nightlyRate = 5000) => ({ id: beds, name: beds, beds, maxGuests: 2, sizeSqm: 30, amenities, nightlyRate }) as unknown as Room;

it("names the bed once when an amenity says the same thing", () => {
  const gains = JSON.stringify(whatMoreBuys(room("1 King bed", ["King bed", "Bathtub"], 6000), room("2 Twin beds", ["Wi-Fi"])));
  expect(gains.match(/king bed/gi)).toHaveLength(1);
  expect(gains).toContain("bathtub");
});
