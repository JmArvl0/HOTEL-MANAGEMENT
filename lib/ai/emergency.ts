/**
 * A message about a person in danger gets this fixed reply before any AI call, so it is always the same,
 * comes at once and works when Gemini is down. It cannot know every wording: the prompt covers the rest.
 */
export const EMERGENCY_REPLY = `**This may be an emergency. Get help from a person now.**

- If someone is hurt or in danger, call **911**.
- Tell the Manager and the people near you right away.
- Keep yourself and the guests away from the danger.

HAVEN AI cannot call for help. Report repairs after everyone is safe. If nobody is in danger, please ask again in other words.`;

/** Everyday hotel words that only look like danger. */
const EVERYDAY = [
  /\b(fire|smoke)[ -]?(alarms?|detectors?|extinguishers?|exits?|drills?|doors?|hoses?|sprinklers?|safety|escapes?)\b/g,
  /\b(can|may|allowed to|want(s|ed)? to|guests?|they|we|not) smoke\b/g,
  /\bfire (him|her|them|someone|an? (employee|staff|worker))\b/g,
  /\bsunog na (ang )?(ilaw|bulb|bumbilya|toast|tinapay)\b/g,
];
const DANGER = [
  /\b(fire|sunog|nasusunog|smoke|usok|umuusok|explosion|exploded|sumabog)\b/,
  /\balarm\b.*\b(ringing|going off|sounding|tumutunog)\b/,
  /\bgas (leak|smell)\b|\bsmell(s|ing)? (of )?gas\b|\bamoy gas\b/,
  /\bchest pains?\b|\bheart attack\b|\bstroke\b|\bseizures?\b|\bunconscious\b|\bpassed out\b|\bfainted\b|\bchoking\b|\bdrown(ing|ed)\b|\boverdose\b|\bambulance\b/,
  /\b(not|can'?t|cannot|stopped|hard to|trouble|difficulty) breath(e|ing)\b|\bbleeding\b|\bsuicid(e|al)\b|\belectrocuted\b/,
  /\b(hinimatay|nahimatay|walang malay|inaatake|dumudugo|nalulunod|nakuryente)\b|\bhindi (na )?(maka)?hinga\b|\bhindi (na )?(makahinga|humihinga)\b|\bmasakit (ang |yung )?dibdib\b/,
  /\b(gun|baril|knife|kutsilyo|weapon|bomb|bomba|stabbed|sinaksak)\b|\b(threaten\w*|attack(ing|ed)|hurting|assault\w*)\b.*\b(guests?|staff|someone|people|me|us|him|her)\b|\bnananakit\b/,
];

export function isEmergency(question: string): boolean {
  const text = EVERYDAY.reduce((words, everyday) => words.replace(everyday, " "), question.toLowerCase().replaceAll("\u2019", "'"));
  return DANGER.some(danger => danger.test(text)) || DANGER[1].test(question.toLowerCase());
}
