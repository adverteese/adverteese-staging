import logger from "./logger.ts";

interface HcaptchaVerifyResponse {
  success?: boolean;
  hostname?: string;
  "error-codes"?: string[];
}

export async function verifyCaptcha(
  token: string,
  remoteIp?: string,
): Promise<boolean> {
  const secret = Deno.env.get("HCAPTCHA_SECRET_KEY");
  if (!secret || !token) {
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const params = new URLSearchParams({ secret, response: token });
    if (remoteIp) {
      params.set("remoteip", remoteIp);
    }

    const response = await fetch("https://hcaptcha.com/siteverify", {
      method: "POST",
      body: params,
      signal: controller.signal,
    });

    if (!response.ok) {
      logger.warn("verifyCaptcha non-200 response", { status: response.status });
      return false;
    }

    const data = await response.json() as HcaptchaVerifyResponse;
    if (data.success !== true) {
      logger.warn("verifyCaptcha rejected token", {
        hostname: data.hostname,
        errorCodes: data["error-codes"] ?? [],
      });
    }
    return data.success === true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      logger.error("verifyCaptcha request aborted", error);
      return false;
    }
    logger.error("verifyCaptcha error", error);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
