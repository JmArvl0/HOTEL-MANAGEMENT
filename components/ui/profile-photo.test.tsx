// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfilePhoto, ProfilePhotoProvider } from "./profile-photo";
import { ProfilePhotoSettings, preparePhoto } from "./profile-photo-settings";
import { Modal } from "./Modal";

const viewer = "6720c312-3f05-4e48-bb0a-47ddad482906";
const other = "6720c312-3f05-4e48-bb0a-47ddad482907";
const guest = "GST-123ABCD0";
const first = "https://example.test/first.webp", second = "https://example.test/second.webp";
const thumb = "data:image/webp;base64,UklGRg==";
const file = new File(["sample"], "photo.jpg", { type: "image/jpeg" });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function images() {
  const close = vi.fn(), drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 400, close })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(thumb);
  return { close, drawImage };
}
function account(id = viewer) {
  return <ProfilePhotoProvider viewerId={id}>
    <ProfilePhoto self /><ProfilePhoto userId={id} />
    <ProfilePhotoSettings />
  </ProfilePhotoProvider>;
}

it("batches distinct staff and guest IDs and never resolves names or missing IDs", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ self: null, photos: { [other]: first }, guests: { [guest]: second } }));
  vi.stubGlobal("fetch", fetch);
  const { container } = render(<ProfilePhotoProvider viewerId={viewer}>
    <ProfilePhoto self /><ProfilePhoto userId={other} /><ProfilePhoto userId={other} />
    <ProfilePhoto guestId={guest} /><ProfilePhoto userId="A name" /><ProfilePhoto />
  </ProfilePhotoProvider>);
  await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(3));
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, params] = fetch.mock.calls[0];
  expect(url).toBe("/api/account/profile/photo");
  expect(params.headers["x-haven-account-id"]).toBe(viewer);
  expect(JSON.parse(params.body)).toEqual({ self: true, ids: [other], guestIds: [guest] });
  expect([...container.querySelectorAll("img")].map(img => img.src)).toEqual([first, first, second]);
});

it("starts a fresh cache when the signed-in user changes", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ self: first })).mockResolvedValueOnce(Response.json({ self: null }));
  vi.stubGlobal("fetch", fetch);
  const { container, rerender } = render(account());
  await screen.findByText("Change photo");
  expect(container.querySelectorAll("img")).toHaveLength(3);
  rerender(account(other));
  expect(container.querySelector("img")).toBeNull();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls[1][1].headers["x-haven-account-id"]).toBe(other);
});

it("previews a center crop before saving and updates every photo after confirmed saves and removal", async () => {
  const { drawImage, close } = images();
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ self: null }))
    .mockResolvedValueOnce(Response.json({ self: first }))
    .mockResolvedValueOnce(Response.json({ self: second }))
    .mockResolvedValueOnce(Response.json({ self: null }));
  vi.stubGlobal("fetch", fetch);
  const { container } = render(account());
  for (const expected of [first, second]) {
    await waitFor(() => expect(screen.getByRole("button", { name: expected === first ? "Add photo" : "Change photo" }).hasAttribute("disabled")).toBe(false));
    fireEvent.change(screen.getByLabelText("Profile image"), { target: { files: [file] } });
    const dialog = await screen.findByRole("dialog", { name: "Photo preview" });
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(thumb);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 200, 0, 400, 400, 0, 0, 320, 320);
    expect(close).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Save photo"));
    await waitFor(() => expect([...container.querySelectorAll("img")].map(img => img.src)).toEqual([expected, expected, expected]));
  }
  expect(fetch.mock.calls[1][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ photo: thumb }) });
  fireEvent.click(screen.getByText("Remove"));
  expect(fetch).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByText("Confirm removal"));
  await screen.findByText("Profile photo removed.");
  expect(fetch.mock.calls[3][1]).toMatchObject({ method: "DELETE", body: undefined });
  expect(container.querySelector("img")).toBeNull();
});

it("rejects empty, oversized and invalid files before decoding or uploading", async () => {
  const decode = vi.fn();
  vi.stubGlobal("createImageBitmap", decode);
  for (const bad of [new File([], "empty.jpg", { type: "image/jpeg" }), new File(["sample"], "bad.gif", { type: "image/gif" }), new File([new Uint8Array(5242881)], "big.png", { type: "image/png" })]) {
    await expect(preparePhoto(bad)).rejects.toThrow("5 MB");
  }
  expect(decode).not.toHaveBeenCalled();
});

it("does not carry a pending photo from one signed-in account to another", async () => {
  images();
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ self: null })).mockResolvedValueOnce(Response.json({ self: null }));
  vi.stubGlobal("fetch", fetch);
  const { rerender } = render(account());
  await waitFor(() => expect(screen.getByText("Add photo").hasAttribute("disabled")).toBe(false));
  fireEvent.change(screen.getByLabelText("Profile image"), { target: { files: [file] } });
  await screen.findByRole("dialog", { name: "Photo preview" });
  rerender(account(other));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls.map(([, params]) => params.method)).toEqual(["POST", "POST"]);
});

it("closes the parent Settings dialog with Escape after a completed photo change", async () => {
  images();
  const close = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ self: null })).mockResolvedValueOnce(Response.json({ self: first })));
  render(<ProfilePhotoProvider viewerId={viewer}>
    <Modal isOpen title="Settings" onClose={close}><ProfilePhotoSettings /></Modal>
  </ProfilePhotoProvider>);
  await waitFor(() => expect(screen.getByText("Add photo").hasAttribute("disabled")).toBe(false));
  const picker = screen.getByLabelText("Profile image");
  fireEvent.input(picker, { target: { files: [file] } });
  fireEvent.change(picker, { target: { files: [file] } });
  fireEvent.click(await screen.findByText("Save photo"));
  await screen.findByText("Profile photo saved.");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByText("Discard your changes?")).toBeNull();
  expect(close).toHaveBeenCalledOnce();
});

it("shows plain icons without requests for unlinked or out-of-scope accounts", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const { container } = render(<ProfilePhotoProvider viewerId={viewer}>
    <ProfilePhoto /><ProfilePhoto self={false} /><ProfilePhoto userId="guest name" /><ProfilePhoto guestId=" " />
  </ProfilePhotoProvider>);
  expect(container.querySelectorAll("svg")).toHaveLength(4);
  expect(container.querySelector("img")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("retries a failed read and preserves the previous photo on an unconfirmed removal", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({ self: first }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  const { container } = render(account());
  fireEvent.click(await screen.findByText("Retry photo"));
  fireEvent.click(await screen.findByText("Remove"));
  fireEvent.click(screen.getByText("Confirm removal"));
  await screen.findByRole("alert");
  expect(container.querySelectorAll("img")).toHaveLength(3);
  fireEvent.click(screen.getByText("Cancel"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
