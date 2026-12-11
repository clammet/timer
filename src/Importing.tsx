import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, ClipboardPaste } from "lucide-react";
import { readShareUrl, type SharedSetup } from "./share";

export function ImportPanel({
  onImport,
  onNotice,
}: {
  onImport: (setup: SharedSetup) => void;
  onNotice: (notice: string) => void;
}) {
  const [mode, setMode] = useState<"clipboard" | "paste" | "camera" | null>(null);
  const [cameraStatus, setCameraStatus] = useState("");
  const preview = useRef<HTMLVideoElement>(null);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => () => operation.current?.abort(), []);

  function close() {
    operation.current?.abort();
    setMode(null);
  }

  function begin() {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    return controller.signal;
  }

  function accept(text: string) {
    const setup = readShareUrl(text);
    if (!setup) return false;
    close();
    onImport(setup);
    return true;
  }

  async function paste() {
    const signal = begin();
    setMode("clipboard");
    let text = "";
    try {
      text = (await navigator.clipboard?.readText()) ?? "";
    } catch {
      // The manual input also works when the browser blocks clipboard reads.
    }
    if (signal.aborted || accept(text)) return;
    if (text.trim()) onNotice("The clipboard does not contain a timer link.");
    setMode("paste");
  }

  function submitLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = new FormData(event.currentTarget).get("link");
    if (typeof text === "string" && !accept(text))
      onNotice("Enter a valid timer link.");
  }

  async function scan() {
    const video = preview.current;
    if (!video) return;
    const signal = begin();
    setMode("camera");
    setCameraStatus("Opening camera…");
    const fail = (message: string) => {
      if (signal.aborted) return;
      close();
      onNotice(message);
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      fail("Camera access requires HTTPS and a supported browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      const stopTracks = () =>
        stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) {
        stopTracks();
        return;
      }

      let scanInterval: number | undefined;
      signal.addEventListener(
        "abort",
        () => {
          window.clearInterval(scanInterval);
          stopTracks();
          video.srcObject = null;
        },
        { once: true },
      );
      for (const track of stream.getVideoTracks()) {
        track.addEventListener("ended", () => fail("The camera stopped."), {
          signal,
        });
      }

      video.srcObject = stream;
      const [{ default: decodeQr }] = await Promise.all([
        import("jsqr"),
        video.play(),
      ]);
      if (signal.aborted) return;
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        fail("Could not scan with the camera.");
        return;
      }

      setCameraStatus("Point the camera at a timer QR code.");
      let lastCode: string | undefined;
      scanInterval = window.setInterval(() => {
        const { videoWidth, videoHeight } = video;
        if (
          !videoWidth ||
          !videoHeight ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          return;
        }
        const scale = Math.min(1, 1280 / Math.max(videoWidth, videoHeight));
        const width = Math.max(1, Math.round(videoWidth * scale));
        const height = Math.max(1, Math.round(videoHeight * scale));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;

        context.drawImage(video, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const code = decodeQr(data, width, height, {
          inversionAttempts: "dontInvert",
        })?.data;
        if (!code || code === lastCode) return;
        lastCode = code;
        if (!accept(code))
          setCameraStatus(
            "That QR code does not contain a timer link. Try another code.",
          );
      }, 250);
    } catch (error) {
      fail(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Camera access was denied."
          : "Could not open the camera.",
      );
    }
  }

  return (
    <section className="surface settings-panel">
      <div className="share-row">
        <h2>Import</h2>
        <div className="share-buttons">
          <button
            className="button secondary compact"
            disabled={mode === "clipboard"}
            onClick={() => void paste()}
          >
            <ClipboardPaste size={18} />
            Paste
          </button>
          <button
            className="button secondary compact"
            aria-expanded={mode === "camera"}
            aria-controls="camera-scan"
            onClick={() => (mode === "camera" ? close() : void scan())}
          >
            <Camera size={18} />
            Camera
          </button>
        </div>
      </div>
      {mode === "paste" && (
        <form className="import-controls" onSubmit={submitLink}>
          <label className="text-field">
            <span>Paste timer link</span>
            <input
              name="link"
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              inputMode="url"
              spellCheck={false}
              required
            />
          </label>
          <div className="share-buttons">
            <button
              className="button secondary compact"
              type="button"
              onClick={close}
            >
              Cancel
            </button>
            <button className="button primary compact">Load</button>
          </div>
        </form>
      )}
      <div id="camera-scan" className="import-controls" hidden={mode !== "camera"}>
        <p className="muted" role="status">
          {cameraStatus}
        </p>
        <video className="camera-preview" ref={preview} muted playsInline />
        <button className="button secondary compact" onClick={close}>
          Cancel
        </button>
      </div>
    </section>
  );
}
