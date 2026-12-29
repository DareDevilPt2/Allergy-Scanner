// Camera barcode scanning.
// Uses the browser's BarcodeDetector where it supports the needed formats
// (Chrome on Android), otherwise loads the barcode-detector ponyfill
// (zxing-wasm) from jsDelivr, which is needed on iPhone.

import { fromScan } from './barcode.js';

export const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
// Pinned version so a library update can't change behaviour unexpectedly.
const PONYFILL_URL = 'https://fastly.jsdelivr.net/npm/barcode-detector@3.2.6/dist/es/ponyfill.min.js';

export class ScanError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // insecure | unsupported | denied | nocamera | inuse | library | other
  }
}

async function createDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.length === FORMATS.length) return new window.BarcodeDetector({ formats });
    } catch {
      /* fall through to the library */
    }
  }
  try {
    const mod = await import(PONYFILL_URL);
    return new mod.BarcodeDetector({ formats: FORMATS });
  } catch {
    throw new ScanError('library', 'The barcode reader could not be loaded.');
  }
}

function cameraError(e) {
  const name = e && e.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return new ScanError('denied', 'Camera permission was denied.');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new ScanError('nocamera', 'No camera was found.');
  if (name === 'NotReadableError' || name === 'AbortError') return new ScanError('inuse', 'The camera is being used by another app.');
  return new ScanError('other', 'The camera could not be started.');
}

export class Scanner {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.timer = null;
    this.running = false;
    this.canvas = document.createElement('canvas');
  }

  // onCode({ codes, display }) is called once with a valid barcode.
  async start(onCode) {
    if (!window.isSecureContext) throw new ScanError('insecure', 'The camera needs a secure (https) page.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new ScanError('unsupported', 'This browser does not allow camera access.');
    }
    // Ask for the camera first, so the permission prompt appears straight away.
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (e) {
      throw cameraError(e);
    }
    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    try {
      await this.video.play();
    } catch {
      /* iOS sometimes rejects play() but still shows frames */
    }

    let detector;
    try {
      detector = await createDetector();
    } catch (e) {
      this.stop();
      throw e;
    }

    this.running = true;
    let last = null;
    let busy = false;
    const tick = async () => {
      if (!this.running || busy) return;
      const v = this.video;
      if (v.readyState < 2 || !v.videoWidth) return;
      busy = true;
      try {
        const scale = Math.min(1, 1280 / v.videoWidth);
        this.canvas.width = Math.round(v.videoWidth * scale);
        this.canvas.height = Math.round(v.videoHeight * scale);
        this.canvas.getContext('2d').drawImage(v, 0, 0, this.canvas.width, this.canvas.height);
        const found = await detector.detect(this.canvas);
        for (const b of found || []) {
          const parsed = fromScan(b.rawValue, b.format);
          if (!parsed.ok) continue;
          // Require the same code on two reads in a row to avoid misreads.
          const key = parsed.codes.join(',');
          if (last === key && this.running) {
            this.stop();
            onCode(parsed);
            return;
          }
          last = key;
        }
      } catch {
        /* a single failed frame is fine */
      } finally {
        busy = false;
      }
    };
    this.timer = setInterval(tick, 180);
  }

  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }
}
