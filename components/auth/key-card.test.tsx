// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { KeyCardStage } from "./key-card";
import LoginForm from "./login-form";
import { RegisterForm } from "./register-form";

const { push, signIn } = vi.hoisted(() => ({ push: vi.fn(), signIn: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ signIn, getSession: async () => ({ user: {} }) }));
vi.mock("@/lib/client-errors", () => ({ fetchPublic: async () => { throw new Error("offline"); }, readResponse: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const stage = () => document.querySelector<HTMLElement>(".haven-vault")!;
const card = () => document.querySelector(".key-card")!.textContent;

it("prints the email, refuses a wrong password and opens the door without delaying the login", async () => {
  signIn.mockResolvedValueOnce({ error: "CredentialsSignin" }).mockResolvedValueOnce({ error: null });
  const { container } = render(<KeyCardStage photo="/room.webp"><LoginForm callbackUrl="/account" /></KeyCardStage>);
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
  render(<KeyCardStage photo="/room.webp"><RegisterForm callbackUrl="/account" /></KeyCardStage>);
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Ava" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Reyes" } });
  expect(card()).toContain("Ava Reyes");
});
