// Quick automatic check that a generated image or video is really there and
// looks like the right kind of file, before the client is told it is ready.
//
// It never blocks on trouble reaching the file: if the check itself cannot
// run (timeout, network error, not a web link) the file is treated as
// "not checked", not "bad".

export interface MediaCheckResult {
  /** False only when the file was reached and is clearly wrong. */
  ok: boolean;
  /** True when we actually looked at the file. */
  checked: boolean;
  /** Plain-language reason, only when ok is false. */
  problem?: string;
}

const MIN_BYTES = { image: 2_000, video: 50_000 } as const;
const TIMEOUT_MS = 6_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function checkMediaAsset(
  url: string | null | undefined,
  kind: "image" | "video",
  fetchFn: FetchLike = fetch,
): Promise<MediaCheckResult> {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    return { ok: true, checked: false };
  }

  const attempt = async (method: "HEAD" | "GET"): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await fetchFn(url, {
        method,
        headers: method === "GET" ? { Range: "bytes=0-0" } : undefined,
        signal: controller.signal,
        redirect: "follow",
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let response = await attempt("HEAD");
    if (response.status === 405 || response.status === 501) {
      response = await attempt("GET");
    }
    if (response.status === 404 || response.status === 410) {
      return { ok: false, checked: true, problem: `The ${kind} file could not be found.` };
    }
    if (!response.ok && response.status !== 206) {
      // Access problems (401/403/5xx) say nothing about the file itself.
      return { ok: true, checked: false };
    }
    const type = (response.headers.get("content-type") ?? "").toLowerCase();
    if (type && !type.startsWith(`${kind}/`) && !type.startsWith("application/octet-stream")) {
      return {
        ok: false,
        checked: true,
        problem: `The ${kind} file is not a real ${kind} (it came back as ${type.split(";")[0]}).`,
      };
    }
    const range = response.headers.get("content-range");
    const lengthText = range?.split("/")[1] ?? response.headers.get("content-length");
    const length = lengthText ? Number(lengthText) : NaN;
    if (Number.isFinite(length) && length > 0 && length < MIN_BYTES[kind]) {
      return {
        ok: false,
        checked: true,
        problem: `The ${kind} file is far too small to be a real ${kind}.`,
      };
    }
    return { ok: true, checked: true };
  } catch (_error) {
    return { ok: true, checked: false };
  }
}
