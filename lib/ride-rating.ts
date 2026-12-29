/** Client-safe rating choices. Fleet accepts up to 10 tags of 40 characters. */
export const GOOD_RIDE_TAGS = ["Safe driving", "On time", "Friendly", "Clean car"] as const;
export const BAD_RIDE_TAGS = ["Unsafe driving", "Late", "Not polite", "Car not clean"] as const;
export const RIDE_RATING_TAGS = [...GOOD_RIDE_TAGS, ...BAD_RIDE_TAGS] as const;
export const RIDE_STAR_WORDS = ["", "Poor", "Fair", "Okay", "Good", "Excellent"] as const;
