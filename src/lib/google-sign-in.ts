import "server-only";

// These are only replaced for the demo, which has its own pretend sign-in page.
const TEST_BASE = process.env.GOOGLE_API_BASE;
export const AUTH_PAGE = (TEST_BASE && process.env.DEMO_SIGN_IN_PAGE) || "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = TEST_BASE ? `${TEST_BASE}/token` : "https://oauth2.googleapis.com/token";

export const ATTEMPT_COOKIE = "tripshots_attempt";
export type Attempt = { state: string; nonce: string; verifier: string };

export const redirectUri = () => new URL("/TripShots/api/auth/google/callback", process.env.SITE_URL).href;
