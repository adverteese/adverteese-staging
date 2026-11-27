import UPNG from "https://esm.sh/upng-js@2.1.0?bundle";

type WebpDecodeResult = {
  width: number;
  height: number;
  data: Uint8Array | ArrayBuffer;
};

type WebpDecodeFn = (source: ArrayBuffer) => Promise<WebpDecodeResult>;

let cachedDecodeWebp: WebpDecodeFn | null = null;
const noop = () => {};

function ensureConsoleCompatibility(): void {
  const globalRef = globalThis as unknown as {
    console?: {
      log?: unknown;
      warn?: unknown;
      error?: unknown;
    };
  };
  if (!globalRef.console) {
    globalRef.console = {};
  }
  if (typeof globalRef.console.log !== "function") {
    globalRef.console.log = () => {};
  }
  if (typeof globalRef.console.warn !== "function") {
    globalRef.console.warn = globalRef.console.log;
  }
  if (typeof globalRef.console.error !== "function") {
    globalRef.console.error = globalRef.console.warn;
  }
}

async function getWebpDecoder(): Promise<WebpDecodeFn> {
  ensureConsoleCompatibility();
  if (cachedDecodeWebp) return cachedDecodeWebp;

  const module = await import("https://esm.sh/@jsquash/webp@1.5.0/decode?bundle");
  const candidate = (module as { default?: unknown }).default;
  const init = (module as { init?: unknown }).init;
  if (typeof candidate !== "function") {
    throw new Error("Failed to initialize WEBP decoder module.");
  }
  if (typeof init === "function") {
    await (init as (opts?: { print?: () => void; printErr?: () => void }) =>
      Promise<void>)({
        print: noop,
        printErr: noop,
      });
  }

  cachedDecodeWebp = candidate as WebpDecodeFn;
  return cachedDecodeWebp;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

function hasWebpSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  return bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50; // P
}

export function isLikelyWebpImage(
  bytes: Uint8Array,
  contentType?: string,
  filename?: string,
): boolean {
  const normalizedContentType = typeof contentType === "string"
    ? contentType.split(";")[0].trim().toLowerCase()
    : "";
  if (normalizedContentType === "image/webp") return true;
  if (
    typeof filename === "string" &&
    filename.trim().toLowerCase().endsWith(".webp")
  ) {
    return true;
  }
  return hasWebpSignature(bytes);
}

export async function convertWebpToPngBytes(
  sourceBytes: Uint8Array,
): Promise<Uint8Array> {
  const decodeWebp = await getWebpDecoder();
  const decoded = await decodeWebp(toExactArrayBuffer(sourceBytes));
  if (
    !decoded ||
    !Number.isFinite(decoded.width) ||
    !Number.isFinite(decoded.height) ||
    decoded.width <= 0 ||
    decoded.height <= 0
  ) {
    throw new Error("WEBP decode returned invalid dimensions.");
  }

  const rgba =
    decoded.data instanceof Uint8Array ? decoded.data : new Uint8Array(decoded.data);
  const pngBytes = UPNG.encode(
    [toExactArrayBuffer(rgba)],
    decoded.width,
    decoded.height,
    0,
  );
  return new Uint8Array(pngBytes);
}
