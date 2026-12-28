// Keep the artwork decorative. The service or supply name is always rendered by the caller.
const drawings = [
  [/leak|flood|sparking|broken|water on (the )?floor/, "repair"],
  [/towel|bathrobe/, "towels"],
  [/pillow/, "pillows"],
  [/filter/, "filter"],
  [/toiletr|dental|tooth|soap|shampoo|bath gel|lotion|conditioner|amenit|tissue|razor/, "toiletries"],
  [/baby|crib|cot\b/, "crib"],
  [/water|bottled|drink/, "water"],
  [/breakfast|meal|room service/, "breakfast"],
  [/tea\b|coffee|kettle/, "kettle"],
  [/blanket|duvet|comforter/, "blanket"],
  [/linen|sheet|bedding|bed cover/, "linen"],
  [/slipper/, "slippers"],
  [/light bulb|bulb|lamp/, "bulb"],
  [/iron\b/, "iron"],
  [/cleaner|detergent|sanitiz|disinfect|bleach|spray/, "cleaner"],
  [/housekeeping|cleaning|room clean/, "cleaning"],
  [/laundry|washing/, "laundry"],
  [/repair|maintenance|engineering|tool/, "repair"],
  [/luggage|baggage/, "luggage"],
  [/wheelchair|mobility/, "wheelchair"],
  [/extension|extend stay/, "extension"],
  [/check ?(in|out)|clock|wake ?up/, "clock"],
  [/key\b|room (assistance|change)|quiet room|high floor/, "key"],
  [/celebrat|gift|cake|birthday/, "celebration"],
  [/delivery|multiple/, "delivery"],
  [/package/, "package"],
] as const;

export function ServiceArt({ kind, className, fallback = "bell" }: {
  kind: string | null | undefined;
  className?: string;
  fallback?: "package" | "bell";
}) {
  const text = (kind ?? "").toLowerCase().replace(/[_-]+/g, " ");
  const name = drawings.find(([pattern]) => pattern.test(text))?.[1] ?? fallback;
  return (
    <svg className={className} width="100%" viewBox="0 0 240 160" aria-hidden="true" focusable="false">
      <use href={'/services/illustrations.svg#' + name} width="240" height="160" />
    </svg>
  );
}
