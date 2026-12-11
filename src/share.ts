import { deflateSync, Inflate, strFromU8, strToU8 } from "fflate";
import { isTimer, type Settings, type Store } from "./storage.ts";
import type { Timer } from "./engine.ts";

export interface SharedSetup {
  timers: Timer[];
  settings?: Settings;
}

const sharePrefix = "#share=";
const maxSetupBytes = 5 * 1024 * 1024;
const maxEncodedLength = 8 * 1024 * 1024;

export function createShareLink(address: string, setup: SharedSetup): string {
  const json = JSON.stringify({
    version: 1,
    timers: setup.timers,
    settings: setup.settings,
  });
  const bytes = strToU8(json);
  if (bytes.length > maxSetupBytes)
    throw new Error("Timer setup is too large to share");

  const encoded = btoa(strFromU8(deflateSync(bytes), true))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const url = new URL(address);
  url.hash = sharePrefix + encoded;
  return url.href;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isSettings = (value: unknown): value is Settings =>
  isObject(value) &&
  typeof value.volume === "number" &&
  value.volume >= 0 &&
  value.volume <= 1 &&
  typeof value.muted === "boolean" &&
  typeof value.keepAwake === "boolean";

export function readShareLink(hash: string): SharedSetup | "invalid" | null {
  if (!hash.startsWith(sharePrefix)) return null;
  const encoded = hash.slice(sharePrefix.length);
  if (encoded.length > maxEncodedLength || !/^[\w-]+$/.test(encoded))
    return "invalid";

  try {
    const compressed = strToU8(
      atob(encoded.replace(/-/g, "+").replace(/_/g, "/")),
      true,
    );
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let json = "";
    let size = 0;
    const inflater = new Inflate((chunk, final) => {
      size += chunk.length;
      if (size > maxSetupBytes)
        throw new Error("Timer setup is too large to import");
      json += decoder.decode(chunk, { stream: !final });
    });
    // Limit each inflate call so an oversized expansion can be stopped early.
    const chunkSize = 1024;
    for (let offset = 0; offset < compressed.length; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, compressed.length);
      inflater.push(
        compressed.subarray(offset, end),
        end === compressed.length,
      );
    }

    const value: unknown = JSON.parse(json);
    if (
      !isObject(value) ||
      value.version !== 1 ||
      !Array.isArray(value.timers) ||
      !value.timers.every(isTimer) ||
      new Set(value.timers.map((timer) => timer.id)).size !==
        value.timers.length ||
      (value.settings !== undefined && !isSettings(value.settings))
    )
      return "invalid";

    return { timers: value.timers, settings: value.settings };
  } catch {
    return "invalid";
  }
}

export function readShareUrl(text: string): SharedSetup | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const setup = readShareLink(url.hash);
  return setup === "invalid" ? null : setup;
}

export function applySharedSetup(
  store: Store,
  shared: SharedSetup,
  overwriteSettings: boolean,
): Store {
  return {
    ...store,
    timers: shared.timers,
    settings: (overwriteSettings && shared.settings) || store.settings,
  };
}
