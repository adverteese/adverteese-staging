export type PublishingPlatform =
  | "google_ads"
  | "facebook_ads"
  | "instagram_ads"
  | "tiktok_ads"
  | "youtube_ads";

export type SocialConnectionTarget = "user_connection" | "platform_config";

export const isSocialConnectionTarget = (
  value: unknown,
): value is SocialConnectionTarget => {
  return value === "user_connection" || value === "platform_config";
};

export const SUPPORTED_PUBLISHING_PLATFORMS: PublishingPlatform[] = [
  "google_ads",
  "facebook_ads",
  "instagram_ads",
  "tiktok_ads",
  "youtube_ads",
];

export const isPublishingPlatform = (
  value: unknown,
): value is PublishingPlatform => {
  return typeof value === "string" &&
    SUPPORTED_PUBLISHING_PLATFORMS.includes(value as PublishingPlatform);
};

export const platformFriendlyName = (platform: PublishingPlatform): string => {
  switch (platform) {
    case "google_ads":
      return "Google Ads";
    case "facebook_ads":
      return "Facebook Ads";
    case "instagram_ads":
      return "Instagram Ads";
    case "tiktok_ads":
      return "TikTok Ads";
    case "youtube_ads":
      return "YouTube Ads";
    default:
      return platform;
  }
};

export const getPlatformOAuthConfig = (platform: PublishingPlatform) => {
  switch (platform) {
    case "google_ads":
      return {
        authUrl: Deno.env.get("SOCIAL_GOOGLE_AUTH_URL"),
        tokenUrl: Deno.env.get("SOCIAL_GOOGLE_TOKEN_URL"),
        clientId: Deno.env.get("SOCIAL_GOOGLE_CLIENT_ID"),
        clientSecret: Deno.env.get("SOCIAL_GOOGLE_CLIENT_SECRET"),
        scope: Deno.env.get("SOCIAL_GOOGLE_SCOPE") ?? "",
      };
    case "facebook_ads":
      return {
        authUrl: Deno.env.get("SOCIAL_FACEBOOK_AUTH_URL"),
        tokenUrl: Deno.env.get("SOCIAL_FACEBOOK_TOKEN_URL"),
        clientId: Deno.env.get("SOCIAL_FACEBOOK_CLIENT_ID"),
        clientSecret: Deno.env.get("SOCIAL_FACEBOOK_CLIENT_SECRET"),
        scope: Deno.env.get("SOCIAL_FACEBOOK_SCOPE") ?? "",
      };
    case "instagram_ads":
      return {
        authUrl: Deno.env.get("SOCIAL_INSTAGRAM_AUTH_URL"),
        tokenUrl: Deno.env.get("SOCIAL_INSTAGRAM_TOKEN_URL"),
        clientId: Deno.env.get("SOCIAL_INSTAGRAM_CLIENT_ID"),
        clientSecret: Deno.env.get("SOCIAL_INSTAGRAM_CLIENT_SECRET"),
        scope: Deno.env.get("SOCIAL_INSTAGRAM_SCOPE") ?? "",
      };
    case "tiktok_ads":
      return {
        authUrl: Deno.env.get("SOCIAL_TIKTOK_AUTH_URL"),
        tokenUrl: Deno.env.get("SOCIAL_TIKTOK_TOKEN_URL"),
        clientId: Deno.env.get("SOCIAL_TIKTOK_CLIENT_ID"),
        clientSecret: Deno.env.get("SOCIAL_TIKTOK_CLIENT_SECRET"),
        scope: Deno.env.get("SOCIAL_TIKTOK_SCOPE") ?? "",
      };
    case "youtube_ads":
      return {
        authUrl: Deno.env.get("SOCIAL_YOUTUBE_AUTH_URL"),
        tokenUrl: Deno.env.get("SOCIAL_YOUTUBE_TOKEN_URL"),
        clientId: Deno.env.get("SOCIAL_YOUTUBE_CLIENT_ID"),
        clientSecret: Deno.env.get("SOCIAL_YOUTUBE_CLIENT_SECRET"),
        scope: Deno.env.get("SOCIAL_YOUTUBE_SCOPE") ?? "",
      };
  }
};

const textEncoder = new TextEncoder();

const base64UrlFromBytes = (value: Uint8Array): string => {
  let binary = "";
  for (const byte of value) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};

const bytesFromBase64Url = (value: string): Uint8Array | null => {
  try {
    let normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const paddingLength = normalized.length % 4;
    if (paddingLength > 0) {
      normalized += "=".repeat(4 - paddingLength);
    }
    const decoded = atob(normalized);
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index += 1) {
      bytes[index] = decoded.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
};

const signStatePayload = async (
  payload: string,
  secret: string,
): Promise<string | null> => {
  if (!secret.trim()) return null;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      textEncoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      textEncoder.encode(payload),
    );
    return base64UrlFromBytes(new Uint8Array(signature));
  } catch {
    return null;
  }
};

const verifyStatePayloadSignature = async (
  payload: string,
  signature: string,
  secret: string,
): Promise<boolean> => {
  if (!secret.trim()) return false;
  const signatureBytes = bytesFromBase64Url(signature);
  if (!signatureBytes) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      textEncoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes,
      textEncoder.encode(payload),
    );
  } catch {
    return false;
  }
};

const base64UrlEncodeString = (value: string): string =>
  base64UrlFromBytes(textEncoder.encode(value));

const base64UrlDecodeString = (value: string): string | null => {
  const bytes = bytesFromBase64Url(value);
  if (!bytes) return null;
  try {
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
};

export const encodeStateToken = async (
  userId: string,
  platform: PublishingPlatform,
  issuedAt: number,
  secret: string,
  setAsDefault: boolean = false,
  target: SocialConnectionTarget = "user_connection",
): Promise<string> => {
  const payload = JSON.stringify({
    userId,
    platform,
    issuedAt,
    setAsDefault,
    target,
  });
  const encodedPayload = base64UrlEncodeString(payload);
  const signature = await signStatePayload(encodedPayload, secret);
  if (!signature) {
    throw new Error("Unable to sign OAuth state token");
  }
  return `${encodedPayload}.${signature}`;
};

export const decodeStateToken = async (
  value: string,
  secret: string,
): Promise<
  | {
    userId: string;
    platform: PublishingPlatform;
    issuedAt: number;
    setAsDefault: boolean;
    target: SocialConnectionTarget;
  }
  | null
> => {
  try {
    const [encodedPayload, signature] = value.split(".");
    if (!encodedPayload || !signature) return null;
    const validSignature = await verifyStatePayloadSignature(
      encodedPayload,
      signature,
      secret,
    );
    if (!validSignature) return null;

    const decoded = base64UrlDecodeString(encodedPayload);
    if (!decoded) return null;
    const parsed = JSON.parse(decoded) as {
      userId?: unknown;
      platform?: unknown;
      issuedAt?: unknown;
      setAsDefault?: unknown;
      target?: unknown;
    };
    if (typeof parsed.userId !== "string") return null;
    if (typeof parsed.platform !== "string") return null;
    if (!isPublishingPlatform(parsed.platform)) return null;
    if (
      typeof parsed.issuedAt !== "number" || !Number.isFinite(parsed.issuedAt)
    ) return null;

    return {
      userId: parsed.userId,
      platform: parsed.platform,
      issuedAt: parsed.issuedAt,
      setAsDefault: parsed.setAsDefault === true,
      target: isSocialConnectionTarget(parsed.target)
        ? parsed.target
        : "user_connection",
    };
  } catch {
    return null;
  }
};

export const buildOAuthRedirectUri = (req: Request): string => {
  const explicit = Deno.env.get("SOCIAL_CONNECT_CALLBACK_URL");
  if (explicit && explicit.trim().length > 0) return explicit.trim();
  const url = new URL(req.url);
  return `${url.origin}/functions/v1/social-connect-callback`;
};
