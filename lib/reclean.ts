export const recleanReasons = ["Whole room", "Bathroom", "Linen", "Smell", "Spill"] as const;
export type RecleanReason = (typeof recleanReasons)[number];
