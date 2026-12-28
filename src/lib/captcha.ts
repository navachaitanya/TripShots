import "server-only";
import { DriveError } from "./drive";
import { captchaActive, type Settings } from "./settings";

const refused = () => new DriveError(400, "captcha", "The security check did not finish. Try again.");

/** Asks Cloudflare whether the answer from the page is real. Each answer works once. */
export async function checkCaptcha(answer: unknown): Promise<void> {
  if (typeof answer !== "string" || !answer || answer.length > 2048) throw refused();
  let result: { success?: boolean; "error-codes"?: string[] };
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: answer }),
    });
    result = await res.json();
  } catch (error) {
    console.error("Cloudflare Turnstile cannot be reached:", (error as Error).message);
    throw new DriveError(502, "captcha", "The security check cannot be reached right now. Try again in a minute.");
  }
  if (result.success === true) return;
  const codes = result["error-codes"] ?? [];
  if (codes.some((code) => code.endsWith("-input-secret"))) {
    console.error("Cloudflare does not accept TURNSTILE_SECRET_KEY.");
    throw new DriveError(502, "captcha", "The security check is not set up correctly. TURNSTILE_SECRET_KEY on the server is wrong.");
  }
  throw refused();
}

/** Every way to sign in calls this first. It does nothing while the check is off. */
export async function requireCaptcha(settings: Settings, answer: unknown): Promise<void> {
  if (captchaActive(settings)) await checkCaptcha(answer);
}
