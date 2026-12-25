import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppConfig } from '../../config/env.js';
import type { SendResult } from '../email/email.js';
import { SendError } from '../messaging/sendError.js';

/**
 * Outgoing WhatsApp messages (monthly reports), through Meta's official Cloud API only.
 *
 *  - none:   not configured. Every send fails (non-retryable) with a clear message.
 *  - outbox: development only. Writes the message to a folder and reports it as SIMULATED.
 *  - meta:   WhatsApp Business Cloud API. A business may only start a conversation with a message
 *            template approved by Meta, so only the template's values are sent, not free text.
 * Setup: docs/whatsapp-reports.md.
 */
export interface WhatsAppMessage {
  /** +<country code><number> */
  to: string;
  /** Values of the template's {{1}}, {{2}}, … in order. */
  parameters: string[];
  deliveryId: string;
}

export interface WhatsAppSender {
  readonly provider: string;
  readonly deliversForReal: boolean;
  send(message: WhatsAppMessage): Promise<SendResult>;
}

export class DisabledWhatsAppSender implements WhatsAppSender {
  readonly provider = 'none';
  readonly deliversForReal = false;
  async send(): Promise<SendResult> {
    throw new SendError('WhatsApp is not configured on the server (WHATSAPP_PROVIDER=none). Nothing was sent.', false);
  }
}

export class OutboxWhatsAppSender implements WhatsAppSender {
  readonly provider = 'outbox';
  readonly deliversForReal = false;
  constructor(private readonly directory: string) {}
  async send(message: WhatsAppMessage): Promise<SendResult> {
    const folder = join(resolve(this.directory), message.deliveryId.replace(/[^A-Za-z0-9-]/g, '_'));
    try {
      await mkdir(folder, { recursive: true });
      await writeFile(
        join(folder, 'whatsapp.json'),
        JSON.stringify({ note: 'Written by the local outbox adapter. This message was NOT sent.', to: message.to, parameters: message.parameters }, null, 2),
      );
    } catch (err) {
      throw new SendError(`Could not write to the local outbox: ${(err as Error).message}`, true);
    }
    return { provider: this.provider, messageId: message.deliveryId, simulated: true };
  }
}

/** In-memory sender for automated tests. */
export class RecordingWhatsAppSender implements WhatsAppSender {
  readonly provider = 'whatsapp-test';
  readonly deliversForReal = true;
  readonly sent: WhatsAppMessage[] = [];
  async send(message: WhatsAppMessage): Promise<SendResult> {
    this.sent.push(message);
    return { provider: this.provider, messageId: `wa-${this.sent.length}`, simulated: false };
  }
}

/** Codes Meta documents as "wait and try again": 2/4 overload, limits, service unavailable, unknown error. */
const RETRYABLE_CODES = new Set([2, 4, 80007, 130429, 131000, 131016, 131056, 133004]);
/** What the owner can do about the common permanent errors. */
const HELP: Record<number, string> = {
  10: 'The access token is not allowed to send messages; check its permissions in Meta.',
  190: 'The WhatsApp access token has expired or was revoked; create a new one in Meta and update the server.',
  200: 'The access token is not allowed to send messages; check its permissions in Meta.',
  131026: 'The number cannot receive the message; check that it is on WhatsApp.',
  131030: 'This is a Meta test number: add the recipient to its allowed list in Meta first.',
  132000: 'The approved template does not match the report; compare it with docs/whatsapp-reports.md.',
  132001: 'The message template does not exist or is not approved yet in this language.',
};
/** Failures that happen before the request leaves this server, so nothing can have been sent. */
const NOT_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const TIMEOUT_MS = 20_000;
/**
 * The API has no idempotency key, so an unclear result is never repeated automatically. The words
 * "may or may not have been delivered" also make the owner's page warn before a manual retry.
 */
const unclear = (why: string) => new SendError(`${why} The report may or may not have been delivered; retry only if the recipient did not receive it.`, false);

export class MetaWhatsAppSender implements WhatsAppSender {
  readonly provider = 'whatsapp';
  readonly deliversForReal = true;
  constructor(
    private readonly config: Extract<AppConfig['whatsapp'], { provider: 'meta' }>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: WhatsAppMessage): Promise<SendResult> {
    const c = this.config;
    let response: Response;
    let body: { messages?: { id?: string }[]; error?: { message?: string; code?: number; error_data?: { details?: string } } } | null;
    try {
      response = await this.fetchFn(`https://graph.facebook.com/${c.apiVersion}/${c.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: message.to,
          type: 'template',
          template: {
            name: c.templateName,
            language: { code: c.templateLanguage },
            components: [{ type: 'body', parameters: message.parameters.map((text) => ({ type: 'text', text })) }],
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = (await response.json().catch(() => null)) as typeof body;
    } catch (err) {
      const code = (err as { cause?: { code?: string } }).cause?.code;
      if (code && NOT_CONNECTED.has(code)) throw new SendError(`Could not connect to WhatsApp (${code}). Nothing was sent.`, true);
      throw unclear('WhatsApp did not answer in time.');
    }
    const id = body?.messages?.[0]?.id;
    if (response.ok && id) return { provider: this.provider, messageId: id.slice(0, 300), simulated: false };
    const error = body?.error;
    if (!error) throw unclear(`WhatsApp gave an unexpected answer (HTTP ${response.status}).`);
    const detail = [error.message, error.error_data?.details].filter(Boolean).join(' – ');
    const help = error.code === undefined ? undefined : HELP[error.code];
    throw new SendError(`WhatsApp refused the message${detail ? `: ${detail}` : ` (HTTP ${response.status})`}${help ? `. ${help}` : ''}`, RETRYABLE_CODES.has(error.code ?? -1));
  }
}

export function createWhatsAppSender(config: AppConfig['whatsapp']): WhatsAppSender {
  switch (config.provider) {
    case 'meta':
      return new MetaWhatsAppSender(config);
    case 'outbox':
      return new OutboxWhatsAppSender(config.outboxDirectory);
    case 'none':
      return new DisabledWhatsAppSender();
  }
}
