import "server-only";
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * True when `ant auth login` has stored a profile on this machine (local development).
 * The Anthropic SDK reads it on its own, with no environment variable.
 */
function hasAnthropicSignIn() {
  const base =
    process.env.ANTHROPIC_CONFIG_DIR ||
    (process.platform === "win32" ? join(process.env.APPDATA ?? homedir(), "Anthropic") : join(homedir(), ".config", "anthropic"));
  try {
    return readdirSync(join(base, "credentials")).some((f) => f.endsWith(".json"));
  } catch {
    return false;
  }
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  }
  return value;
}

export const env = {
  /** MongoDB connection string, e.g. mongodb+srv://user:pass@cluster.example.mongodb.net/ */
  get mongoUri() {
    return required("MONGODB_URI", process.env.MONGODB_URI);
  },
  /** Database used inside the cluster. */
  get mongoDb() {
    return process.env.MONGODB_DB || "wedding";
  },
  /** Public origin used in invitation links, e.g. https://wedding.example.com */
  get siteUrl() {
    return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  /** Channel used to deliver phone sign-in codes. */
  get otpChannel(): "sms" | "whatsapp" {
    return process.env.OTP_CHANNEL === "whatsapp" ? "whatsapp" : "sms";
  },
  /**
   * Fixed sign-in codes for test numbers, e.g. "+919800000001=123456,+919800000002=123456".
   * Ignored in production.
   */
  get otpTestCodes(): Map<string, string> {
    if (process.env.NODE_ENV === "production") return new Map();
    return new Map(
      (process.env.OTP_TEST_CODES ?? "")
        .split(",")
        .map((pair) => pair.split("=").map((s) => s.trim()))
        .filter((p): p is [string, string] => p.length === 2 && /^\+\d{7,15}$/.test(p[0]!) && /^\d{6}$/.test(p[1]!)),
    );
  },
  twilio: {
    get accountSid() {
      return process.env.TWILIO_ACCOUNT_SID ?? "";
    },
    get authToken() {
      return process.env.TWILIO_AUTH_TOKEN ?? "";
    },
    /** Sender number (+1…) or Messaging Service SID (MG…). */
    get from() {
      return process.env.TWILIO_FROM ?? "";
    },
    get configured() {
      return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
    },
  },
  whatsapp: {
    get accessToken() {
      return process.env.WHATSAPP_ACCESS_TOKEN ?? "";
    },
    get phoneNumberId() {
      return process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
    },
    get apiVersion() {
      return process.env.WHATSAPP_API_VERSION ?? "v23.0";
    },
    get appSecret() {
      return process.env.WHATSAPP_APP_SECRET ?? "";
    },
    get verifyToken() {
      return process.env.WHATSAPP_VERIFY_TOKEN ?? "";
    },
    /** Approved Meta "authentication" template used for sign-in codes (OTP_CHANNEL=whatsapp). */
    get otpTemplate() {
      return process.env.WHATSAPP_OTP_TEMPLATE ?? "";
    },
    get otpLanguage() {
      return process.env.WHATSAPP_OTP_LANGUAGE ?? "en";
    },
    get configured() {
      return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
    },
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? "";
  },
  /** AI RSVP phone calls: Twilio Programmable Voice + Claude. */
  calls: {
    /**
     * Voice-capable Twilio number (or verified caller ID) the calls come from.
     * Falls back to the SMS number TWILIO_FROM when that is a phone number (not a Messaging Service SID).
     */
    get from() {
      const sms = process.env.TWILIO_FROM ?? "";
      return process.env.TWILIO_VOICE_FROM || (/^\+\d{8,15}$/.test(sms) ? sms : "");
    },
    get twilioConfigured() {
      return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && env.calls.from);
    },
    /** True when an Anthropic credential is in the environment (needed on servers). */
    get agentConfigured() {
      return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) || hasAnthropicSignIn();
    },
    get configured() {
      return this.twilioConfigured && this.agentConfigured;
    },
    get model() {
      return process.env.CALL_AGENT_MODEL || "claude-opus-5-5";
    },
    /**
     * Public origin Twilio sends call webhooks to. Defaults to NEXT_PUBLIC_SITE_URL;
     * set it to a tunnel URL (e.g. ngrok) to receive calls on a local machine.
     */
    get publicUrl() {
      return (process.env.CALLS_PUBLIC_URL || env.siteUrl).replace(/\/$/, "");
    },
    /** Local hours (wedding timezone) when calls may be placed, e.g. "10-20" = 10:00 to 20:00. */
    get hours(): { start: number; end: number } {
      const m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(process.env.CALL_HOURS ?? "");
      const start = m ? Number(m[1]) : 10;
      const end = m ? Number(m[2]) : 20;
      return start < end && end <= 24 ? { start, end } : { start: 10, end: 20 };
    },
    /** Calls in progress at once (Twilio trial accounts allow 1). */
    get maxConcurrent() {
      return clampInt(process.env.CALL_MAX_CONCURRENT, 1, 20, 2);
    },
    /** Dial attempts per call when nobody answers. */
    get maxAttempts() {
      return clampInt(process.env.CALL_MAX_ATTEMPTS, 1, 6, 3);
    },
    /** Optional voice overrides, e.g. CALL_VOICE_HI_IN=Polly.Kajal-Neural */
    voice(language: string) {
      return process.env[`CALL_VOICE_${language.replace("-", "_").toUpperCase()}`] || "";
    },
  },
};

function clampInt(value: string | undefined, min: number, max: number, fallback: number) {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
