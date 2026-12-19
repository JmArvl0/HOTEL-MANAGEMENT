import { describe, expect, it } from "vitest";
import { newPasswordSchema } from "./input-validation";
import { passwordProblem } from "./password-policy";

describe("shared password policy", () => {
  it.each(["Short1!", "no-uppercase1!", "NO-LOWERCASE1!", "MissingDigits!", "MissingSymbol12", "Whitespace 42", "Aa9!" + "é".repeat(35)])("rejects incomplete or oversized input (%#)", value => {
    expect(passwordProblem(value)).toBeTruthy();
    expect(newPasswordSchema.safeParse(value).success).toBe(false);
  });
  it.each(["Example1234!", "Aa9!" + "é".repeat(34)])("accepts valid boundaries (%#)", value => {
    expect(passwordProblem(value)).toBe("");
    expect(newPasswordSchema.safeParse(value).success).toBe(true);
  });
});
