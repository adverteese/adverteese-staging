import { Resend } from "npm:resend@4.0.0";
import logger from "./logger.ts";

const apiKey = Deno.env.get("RESEND_API_KEY");
if (!apiKey) {
  logger.error("RESEND_API_KEY is not set");
}

export const resend = apiKey ? new Resend(apiKey) : null;
