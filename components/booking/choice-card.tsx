import { useId } from "react";

/** One of two or three large answers to a question. The title is the radio's name; the hint describes it. */
export function ChoiceCard({ name, value, title, hint, checked, onChoose }: {
  name: string; value: string; title: string; hint: string; checked: boolean; onChoose: () => void;
}) {
  const id = useId();
  return <label className="bk-choice">
    <input type="radio" name={name} value={value} checked={checked} onChange={onChoose} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} />
    <span><b id={`${id}-title`}>{title}</b><small id={`${id}-hint`}>{hint}</small></span>
  </label>;
}
