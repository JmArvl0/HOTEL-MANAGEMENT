/** What a housekeeper checks before a room is finished. The Housekeeping pages and HAVEN AI use the same list. */
export const roomChecklist = [
  { key: "bed_and_linen", label: "Bed made with clean linen" },
  { key: "bathroom", label: "Bathroom clean" },
  { key: "trash", label: "Trash removed" },
  { key: "amenities", label: "Towels and amenities restocked" },
] as const;
/** Every item done. Damage must be reported before the room can be finished. */
export const finishedChecklist = (damage: boolean) => ({ checklist: { ...Object.fromEntries(roomChecklist.map(({ key }) => [key, true])), damage_found: damage } });
