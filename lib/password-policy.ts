export const PASSWORD_MIN = 12;
export const PASSWORD_MAX_BYTES = 72;
const longEnough = (v: string) => Array.from(v).length >= PASSWORD_MIN;
export const passwordRules = [
  { label: `At least ${PASSWORD_MIN} characters`, test: longEnough },
  { label: "Uppercase letter", test: (v: string) => /\p{Lu}/u.test(v) },
  { label: "Lowercase letter", test: (v: string) => /\p{Ll}/u.test(v) },
  { label: "Number", test: (v: string) => /\p{Nd}/u.test(v) },
  { label: "Special character", test: (v: string) => /[\p{P}\p{S}]/u.test(v) },
] as const;

export function passwordProblem(value: string) {
  if (!longEnough(value)) return `Use at least ${PASSWORD_MIN} characters for your password.`;
  if (!passwordRules.every(rule => rule.test(value))) {
    return "Include an uppercase letter, a lowercase letter, a number and a special character.";
  }
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) {
    return "This password is too long. Use a shorter password; some characters take more space.";
  }
  return "";
}
