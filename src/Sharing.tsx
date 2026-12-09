import { useState } from "react";
import { Copy, QrCode } from "lucide-react";
import qrcode from "qrcode-generator";
import { formatTime, totalDuration } from "./engine";
import { createShareLink, type SharedSetup } from "./share.ts";
import { loadStore, type Sound } from "./storage";

// The largest QR code at error correction level L holds 2,953 bytes in byte mode.
const maxQrBytes = 2953;

export function SharePanel({
  onNotice,
}: {
  onNotice: (notice: string) => void;
}) {
  const [includeSettings, setIncludeSettings] = useState(false);
  const [output, setOutput] = useState<
    { qr: string } | { link: string } | null
  >(null);

  async function share(method: "copy" | "qr") {
    setOutput(null);
    let link: string;
    try {
      const store = loadStore();
      link = createShareLink(window.location.href, {
        timers: store.timers,
        settings: includeSettings ? store.settings : undefined,
      });
    } catch {
      onNotice("This timer setup is too large to share as a link.");
      return;
    }

    if (method === "copy") {
      try {
        await navigator.clipboard.writeText(link);
        onNotice("Share link copied");
      } catch {
        setOutput({ link });
      }
      return;
    }

    if (link.length > maxQrBytes) {
      onNotice("This link is too long for a QR code. Use Copy to share it.");
      return;
    }
    const code = qrcode(0, "L");
    code.addData(link);
    code.make();
    setOutput({ qr: code.createDataURL(4) });
  }

  return (
    <section className="surface settings-panel">
      <div className="share-row">
        <h2>Share</h2>
        <div className="share-actions">
          <div className="share-buttons">
            <button
              className="button secondary compact"
              onClick={() => void share("copy")}
            >
              <Copy size={18} />
              Copy
            </button>
            <button
              className="button secondary compact"
              onClick={() => void share("qr")}
            >
              <QrCode size={18} />
              QR
            </button>
          </div>
          <label className="share-checkbox">
            <input
              type="checkbox"
              checked={includeSettings}
              onChange={(event) => {
                setIncludeSettings(event.target.checked);
                setOutput(null);
              }}
            />
            Settings
          </label>
        </div>
      </div>
      {output && "qr" in output && (
        <img
          className="share-qr"
          src={output.qr}
          alt="QR code for the timer setup link"
        />
      )}
      {output && "link" in output && (
        <label className="text-field share-link">
          <span>Copy this link</span>
          <input
            autoFocus
            readOnly
            value={output.link}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
    </section>
  );
}

export function ShareConfirmation({
  shared,
  sounds,
  onCancel,
  onConfirm,
}: {
  shared: SharedSetup | "invalid";
  sounds: Sound[];
  onCancel: () => void;
  onConfirm: (shared: SharedSetup, overwriteSettings: boolean) => void;
}) {
  const [overwriteSettings, setOverwriteSettings] = useState(false);
  if (shared === "invalid") {
    return (
      <main className="settings page">
        <section className="surface settings-panel share-confirmation">
          <h1>Invalid timer link</h1>
          <button autoFocus className="button secondary" onClick={onCancel}>
            Back to timers
          </button>
        </section>
      </main>
    );
  }

  const soundIds = new Set(sounds.map((sound) => sound.id));
  const missingSounds = shared.timers.some((timer) =>
    timer.rounds.some((round) =>
      round.intervals.some(
        (interval) => interval.sound !== null && !soundIds.has(interval.sound),
      ),
    ),
  );
  return (
    <main className="settings page">
      <section className="surface settings-panel share-confirmation">
        <h1>Do you want to overwrite your timers with these:</h1>
        {shared.timers.length ? (
          <ul className="share-timer-list">
            {shared.timers.map((timer) => (
              <li key={timer.id}>
                <strong>{timer.name}</strong>
                <span className="muted mono">
                  {formatTime(totalDuration(timer))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Importing this empty list will clear your saved timers.</p>
        )}
        {missingSounds && (
          <p className="muted">
            Some timers use custom sounds unavailable on this device.
          </p>
        )}
        {shared.settings && (
          <label className="share-checkbox">
            <input
              type="checkbox"
              checked={overwriteSettings}
              onChange={(event) => setOverwriteSettings(event.target.checked)}
            />
            Overwrite settings, too?
          </label>
        )}
        <div className="share-buttons">
          <button autoFocus className="button secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="button primary"
            onClick={() => onConfirm(shared, overwriteSettings)}
          >
            Overwrite timers
          </button>
        </div>
      </section>
    </main>
  );
}
