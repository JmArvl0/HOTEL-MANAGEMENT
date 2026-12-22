import { Bath, Bed, SprayCan, Coffee, Droplets, Footprints, Layers, Lightbulb, Package, Wrench, type LucideIcon } from "lucide-react";
import type { Supply } from "@/lib/supplies";

const icons: [RegExp, LucideIcon][] = [
  [/slipper/, Footprints], [/bulb|lamp|light/, Lightbulb], [/coffee|tea\b|water|minibar|drink/, Coffee], [/clean|detergent|bleach|disinfect/, SprayCan],
  [/shampoo|soap|lotion|conditioner|toiletr/, Droplets], [/towel|robe|bath/, Bath], [/sheet|pillow|blanket|duvet|bed/, Bed], [/linen/, Layers], [/maintenance|engineering|tool|filter|batter/, Wrench],
];

export function SupplyIcon({ item, size = 21 }: { item: Supply; size?: number }) {
  const text = `${item.name} ${item.category}`.toLowerCase();
  const Icon = icons.find(([words]) => words.test(text))?.[1] ?? Package;
  return <Icon size={size} aria-hidden />;
}
