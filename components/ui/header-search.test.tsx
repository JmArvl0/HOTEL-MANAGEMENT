// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HeaderSearch } from "./header-search";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it.each([["Win32", "Ctrl K"], ["MacIntel", "⌘ K"]])("names the shortcut for %s", (platform, keys) => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  render(<HeaderSearch onOpen={() => {}} />);
  expect(screen.getByRole("button").querySelector("kbd")?.textContent).toBe(keys);
});
