import "server-only";
import { env } from "@/lib/env";

export type SendResult = { ok: true; id: string } | { ok: false; error: string; retryable: boolean };

interface TemplatePayload {
  name: string;
  language: string;
  bodyParams: string[];
  /** URL-button parameters, e.g. the code for an authentication template's copy-code button. */
  buttonParams?: string[];
}

/**
 * Sends a WhatsApp message through the Meta WhatsApp Cloud API.
 * Business-initiated conversations require an approved template; free-form
 * text only reaches people who messaged the business in the last 24 hours.
 */
export async function sendWhatsApp(to: string, payload: { text: string } | { template: TemplatePayload }): Promise<SendResult> {
  if (!env.whatsapp.configured) {
    return { ok: false, error: "WhatsApp Cloud API is not configured", retryable: false };
  }

  const recipient = to.replace(/[^0-9]/g, "");
  const body =
    "text" in payload
      ? { messaging_product: "whatsapp", to: recipient, type: "text", text: { preview_url: true, body: payload.text } }
      : {
          messaging_product: "whatsapp",
          to: recipient,
          type: "template",
          template: {
            name: payload.template.name,
            language: { code: payload.template.language },
            components: [
              ...(payload.template.bodyParams.length
                ? [{ type: "body", parameters: payload.template.bodyParams.map((text) => ({ type: "text", text: text || "-" })) }]
                : []),
              ...(payload.template.buttonParams ?? []).map((text, index) => ({
                type: "button",
                sub_type: "url",
                index: String(index),
                parameters: [{ type: "text", text }],
              })),
            ],
          },
        };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${env.whatsapp.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (!res.ok || !json.messages?.[0]?.id) {
      const detail = json.error?.error_data?.details ?? json.error?.message ?? `HTTP ${res.status}`;
      return { ok: false, error: detail, retryable: res.status >= 500 || res.status === 429 };
    }
    return { ok: true, id: json.messages[0].id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error", retryable: true };
  }
}
