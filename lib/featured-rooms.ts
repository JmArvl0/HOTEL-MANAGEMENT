export type FeaturedRoom = {
  id: string; name: string; max_guests: number; beds: string;
  base_rate: number | string; photo_urls: string[] | null;
  description: string; size_sqm: number | null; amenities: unknown;
};

/** A successful empty list is valid. Reject broken rows before caching or rendering. */
export function isFeaturedRoomList(value: unknown): value is FeaturedRoom[] {
  return Array.isArray(value) && value.every(room =>
    room && typeof room.id === "string" && typeof room.name === "string" && room.name.trim() &&
    typeof room.beds === "string" && typeof room.description === "string" &&
    Number.isInteger(room.max_guests) && room.max_guests > 0 &&
    (room.size_sqm === null || Number.isFinite(room.size_sqm)) &&
    (typeof room.base_rate === "number" || (typeof room.base_rate === "string" && room.base_rate.trim())) &&
    Number.isFinite(Number(room.base_rate)) && Number(room.base_rate) >= 0 &&
    (room.photo_urls === null || (Array.isArray(room.photo_urls) && room.photo_urls.every((url: unknown) => typeof url === "string")))
  );
}
