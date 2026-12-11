import { test } from "node:test";
import assert from "node:assert/strict";
import { preset } from "./engine.ts";
import {
  applySharedSetup,
  createShareLink,
  readShareLink,
  readShareUrl,
} from "./share.ts";
import { emptyStore } from "./storage.ts";

const appUrl = "https://example.com/timer/";

test("share links round-trip saved timers and include playback settings only when selected", () => {
  const timer = preset("Tabata");
  timer.name = "Préparation — 🚴";
  timer.rounds[1].intervals[0].sound = "local-sound";
  timer.rounds[1].intervals[0].transition = "loud-beep";
  const settings = { volume: 0.22, muted: true, keepAwake: false };
  const store = {
    ...emptyStore(),
    timers: [timer, preset("Rounds")],
    settings,
    sounds: [
      { id: "local-sound", name: "Track", data: "data:audio/mp3;base64,AA==" },
    ],
    session: { timer, elapsed: 5000, startedAt: null },
  };

  const link = new URL(createShareLink(appUrl + "#old", store));
  assert.equal(link.pathname, "/timer/");
  assert.deepEqual(readShareLink(link.hash), {
    timers: store.timers,
    settings,
  });
  const timersOnly = createShareLink(appUrl, { timers: store.timers });
  assert.deepEqual(readShareLink(new URL(timersOnly).hash), {
    timers: store.timers,
    settings: undefined,
  });
});

test("import replaces the saved list and gates playback settings on separate consent", () => {
  const timer = preset("Custom");
  const store = {
    ...emptyStore(),
    timers: [timer],
    session: { timer, elapsed: 5000, startedAt: null },
    sounds: [
      { id: "local-sound", name: "Track", data: "data:audio/mp3;base64,AA==" },
    ],
  };
  const shared = {
    timers: [preset("Rounds")],
    settings: { volume: 0.3, muted: true, keepAwake: false },
  };
  assert.deepEqual(applySharedSetup(store, shared, false), {
    ...store,
    timers: shared.timers,
  });
  assert.deepEqual(applySharedSetup(store, shared, true), {
    ...store,
    ...shared,
  });
  assert.deepEqual(applySharedSetup(store, { timers: [] }, true), {
    ...store,
    timers: [],
  });
});

test("malformed links are rejected instead of becoming partial or empty imports", () => {
  const timer = preset("Rounds");
  const broken = structuredClone(timer);
  broken.rounds[0].intervals[0].duration = 0;
  for (const setup of [
    { timers: [timer, broken] },
    { timers: [timer, timer] },
    { timers: [timer], settings: { volume: 3, muted: false, keepAwake: true } },
  ]) {
    assert.equal(
      readShareLink(new URL(createShareLink(appUrl, setup)).hash),
      "invalid",
    );
  }
  assert.equal(readShareLink("#share=%"), "invalid");
  assert.equal(readShareLink("#share="), "invalid");
  assert.equal(readShareLink("#other"), null);
});

test("pasted and scanned text imports the setup from a complete Copy link", () => {
  const shared = {
    timers: [preset("Rounds")],
    settings: { volume: 0.3, muted: true, keepAwake: false },
  };
  const link = createShareLink(appUrl, shared);
  assert.deepEqual(readShareUrl(` \n${link}\r\n`), shared);
  assert.deepEqual(readShareUrl(link.replace("https:", "http:")), shared);
  for (const text of [
    "",
    appUrl,
    "not a URL",
    appUrl + "#share=invalid",
    new URL(link).hash,
    link.replace("https:", "javascript:"),
  ]) {
    assert.equal(readShareUrl(text), null);
  }
});
