// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeyCardStage } from "./key-card";
import { enterAccount } from "./key-walk";
import LoginForm from "./login-form";
import { RegisterForm } from "./register-form";

const { push, signIn, getSession } = vi.hoisted(() => ({
  push: vi.fn(), signIn: vi.fn(), getSession: vi.fn(async () => ({ user: { otpPending: false } })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signIn, getSession }));
vi.mock("@/lib/client-errors", () => ({ fetchPublic: async () => { throw new Error("offline"); }, readResponse: vi.fn() }));
afterEach(() => {
  window.dispatchEvent(new Event("pagehide"));
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const stage = () => document.querySelector<HTMLElement>(".haven-vault")!;
const card = () => document.querySelector(".key-card")!.textContent;

it("prints the email, refuses a wrong password and opens the door without delaying the login", async () => {
  signIn.mockResolvedValueOnce({ error: "CredentialsSignin" }).mockResolvedValueOnce({ error: null });
  const { container } = render(<KeyCardStage><LoginForm callbackUrl="/account" /></KeyCardStage>);
  expect(card()).toContain("Your key");
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "ava@example.invalid" } });
  expect(card()).toContain("ava@example.invalid");
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong" } });
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(stage().dataset.key).toBe("error"));
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(stage().dataset.key).toBe("open"));
  expect(push).toHaveBeenCalledWith("/account");
  expect(card()).not.toContain("wrong");
  expect(document.querySelector(".key-scene")!.getAttribute("aria-hidden")).toBe("true");
});

it("prints the name while an account is created", () => {
  render(<KeyCardStage><RegisterForm callbackUrl="/account" /></KeyCardStage>);
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Ava" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Reyes" } });
  expect(card()).toContain("Ava Reyes");
});

it.each(["customer-shell", "app-shell"])("keeps the door through a loader and opens on the mounted %s", async shell => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  signIn.mockResolvedValueOnce({ error: null });
  const { container, rerender } = render(<KeyCardStage><LoginForm /></KeyCardStage>);
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/auth/continue"));
  const walk = document.querySelector<HTMLElement>(".key-walk")!;
  expect(walk.querySelector(".key-card")).toBeTruthy();
  expect(walk.querySelector("input, form, button, a")).toBeNull();
  rerender(<div className="haven-loader" />);
  const ended = (animationName: string) => fireEvent(walk, Object.assign(new Event("animationend"), { animationName }));
  ended("key-tap");
  expect(walk.hasAttribute("data-enter")).toBe(false);
  rerender(<div className={shell} ref={el => {
    if (el) el.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
  }} />);
  await waitFor(() => expect(walk.hasAttribute("data-enter")).toBe(true));
  ended("key-cross");
  expect(walk.isConnected).toBe(false);
});

it("keeps the door shut while a second verification step is required", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  signIn.mockResolvedValueOnce({ error: null });
  getSession.mockResolvedValueOnce({ user: { otpPending: true } });
  const { container } = render(<KeyCardStage><LoginForm /></KeyCardStage>);
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/verify?callbackUrl=%2Fauth%2Fcontinue"));
  expect(document.querySelector(".key-walk")).toBeNull();
});

it("respects reduced motion, routes a site-home callback by role and keeps the booking return path", () => {
  const router = { push, refresh: vi.fn() };
  render(<KeyCardStage><LoginForm /></KeyCardStage>);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  enterAccount(router, "/");
  expect(push).toHaveBeenLastCalledWith("/auth/continue");
  expect(document.querySelector(".key-walk")).toBeNull();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  enterAccount(router, "/booking/details?guests=2");
  expect(push).toHaveBeenLastCalledWith("/booking/details?guests=2");
  expect(document.querySelector(".key-walk")).toBeNull();
});
