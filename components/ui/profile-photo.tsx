"use client";

import Image from "next/image";
import { UserRound } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import "./profile-photo.css";

const endpoint = "/api/account/profile/photo";
const maxBatch = 60;
const freshness = 2 * 60_000;
const accountId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const guestKey = /^[a-zA-Z0-9_-]{1,100}$/;
type Photo = string | null | undefined | false; // URL, no photo, waiting, unavailable
type Lookup = { self?: string | null; photos: Record<string, string>; guests: Record<string, string> };

// This store lives only for the signed-in viewer's shell. Never persist a private
// image URL in local storage or reuse its lookup after the account changes.
function photoStore(viewerId: string) {
  const cache = new Map<string, { photo: Photo; until: number }>();
  const listeners = new Map<string, Set<() => void>>();
  const queued = new Set<string>();
  const pending = new Set<string>();

  function publish(key: string, photo: Photo) {
    cache.set(key, { photo, until: Date.now() + (photo === false ? 10_000 : freshness) });
    listeners.get(key)?.forEach(notify => notify());
  }

  async function request(method: "POST" | "PUT" | "DELETE", body?: object) {
    // A POST here is a private batched read, not a saved hotel record.
    const response = await fetch(endpoint, {
      method, cache: "no-store",
      headers: { "Content-Type": "application/json", "x-haven-account-id": viewerId },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error("Photo request failed");
    return await response.json() as Lookup;
  }

  async function flush() {
    const keys = [...queued].filter(key => listeners.has(key));
    queued.clear();
    for (let index = 0; index < keys.length; index += maxBatch) {
      const batch = keys.slice(index, index + maxBatch);
      const ids = batch.filter(key => key.startsWith("user:")).map(key => key.slice(5));
      const guestIds = batch.filter(key => key.startsWith("guest:")).map(key => key.slice(6));
      batch.forEach(key => pending.add(key));
      try {
        const data = await request("POST", { self: batch.includes("self"), ids, guestIds });
        for (const key of batch) {
          const photo = key === "self" ? data.self : key.startsWith("guest:") ? data.guests[key.slice(6)] : data.photos[key.slice(5)];
          // A newer save may already have supplied the current photo.
          if (pending.delete(key)) publish(key, typeof photo === "string" ? photo : null);
        }
      } catch {
        for (const key of batch) if (pending.delete(key)) publish(key, false);
      }
    }
    for (const [key, entry] of cache) {
      if (!listeners.has(key) && entry.until < Date.now()) cache.delete(key);
    }
  }

  function load(key: string) {
    if (pending.has(key)) return;
    if (!queued.size) setTimeout(() => void flush(), 12);
    queued.add(key);
  }
  return {
    viewerId,
    read: (key: string) => cache.get(key)?.photo,
    subscribe(key: string, notify: () => void) {
      const set = listeners.get(key) ?? new Set();
      set.add(notify);
      listeners.set(key, set);
      if ((cache.get(key)?.until ?? 0) <= Date.now()) load(key);
      return () => {
        set.delete(notify);
        if (!set.size) listeners.delete(key);
      };
    },
    retry() {
      publish("self", undefined);
      load("self");
    },
    async save(photo: string | null) {
      const result = photo ? await request("PUT", { photo }) : await request("DELETE");
      if (photo ? !result.self : result.self !== null) throw new Error("Photo update unconfirmed");
      pending.delete("self");
      queued.delete("self");
      publish("self", result.self);
    },
  };
}

const PhotoContext = createContext<ReturnType<typeof photoStore> | null>(null);
export function ProfilePhotoProvider({ viewerId, children }: { viewerId?: string; children: ReactNode }) {
  const store = useMemo(() => viewerId ? photoStore(viewerId) : null, [viewerId]);
  return <PhotoContext.Provider key={viewerId} value={store}>{children}</PhotoContext.Provider>;
}
type PhotoSubject = { self?: boolean; userId?: string | null; guestId?: string | null };
const noSubscription = () => {};
const serverPhoto = () => undefined;

function usePhoto({ self, userId, guestId }: PhotoSubject) {
  const store = useContext(PhotoContext);
  const key = self || (userId && userId === store?.viewerId) ? "self"
    : userId && accountId.test(userId) ? "user:" + userId
      : guestId && guestKey.test(guestId) ? "guest:" + guestId : "";
  const subscribe = useCallback((notify: () => void) => store && key ? store.subscribe(key, notify) : noSubscription, [store, key]);
  const photo = useSyncExternalStore(subscribe, () => store?.read(key), serverPhoto);
  return { photo, store };
}
export function useMyProfilePhoto() {
  return usePhoto({ self: true });
}

export function PhotoFrame({ photo, size = 40, className = "" }: { photo: Photo; size?: number; className?: string }) {
  return <span aria-hidden="true" className={`haven-profile-photo ${className}`} style={{ width: size, height: size }}>
    <UserRound size="56%" strokeWidth={1.9} />
    {photo && <Image key={photo} src={photo} alt="" width={size} height={size} unoptimized loading="lazy"
      onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

export function ProfilePhoto({ size, className, ...subject }: PhotoSubject & { size?: number; className?: string }) {
  const { photo } = usePhoto(subject);
  return <PhotoFrame photo={photo} size={size} className={className} />;
}
