import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { WHATSAPP_TEMPLATE_BODY } from '../src/modules/monthlyReports/whatsappTemplate.js';
import { DisabledWhatsAppSender, MetaWhatsAppSender } from '../src/modules/whatsapp/whatsapp.js';

const config = { provider: 'meta', phoneNumberId: '1234567890', accessToken: 'EAAG-token-value-1234567', templateName: 'monthly_shop_report', templateLanguage: 'en', apiVersion: 'v27.0' } as const;
const message = { to: '+919876543210', parameters: ['Shop', 'November 2026'], deliveryId: 'd1' };
const answering = (status: number, body: unknown) =>
  new MetaWhatsAppSender(config, (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch);
const failing = (err: unknown) =>
  new MetaWhatsAppSender(config, (async () => {
    throw err;
  }) as typeof fetch);

describe('WhatsApp Cloud API sender', () => {
  it('sends the approved template with its values in order', async () => {
    let url = '';
    let init: RequestInit = {};
    const sender = new MetaWhatsAppSender(config, (async (u: string, i: RequestInit) => {
      url = u;
      init = i;
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] }), { status: 200 });
    }) as unknown as typeof fetch);
    expect(await sender.send(message)).toEqual({ provider: 'whatsapp', messageId: 'wamid.X', simulated: false });
    expect(url).toBe('https://graph.facebook.com/v27.0/1234567890/messages');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer EAAG-token-value-1234567' });
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '+919876543210',
      type: 'template',
      template: {
        name: 'monthly_shop_report',
        language: { code: 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Shop' }, { type: 'text', text: 'November 2026' }] }],
      },
    });
  });

  it('retries only when nothing can have been sent; unclear results wait for the owner', async () => {
    await expect(answering(429, { error: { message: 'Rate limit hit', code: 130429 } }).send(message)).rejects.toMatchObject({ retryable: true });
    await expect(answering(400, { error: { message: 'No template', code: 132001 } }).send(message)).rejects.toMatchObject({ retryable: false });
    await expect(failing(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })).send(message)).rejects.toMatchObject({ retryable: true });
    const unclear = { retryable: false, message: expect.stringContaining('may or may not have been delivered') };
    await expect(failing(new DOMException('timeout', 'TimeoutError')).send(message)).rejects.toMatchObject(unclear);
    await expect(answering(502, '<html>bad gateway</html>').send(message)).rejects.toMatchObject(unclear);
    await expect(answering(200, {}).send(message)).rejects.toMatchObject(unclear);
    await expect(new DisabledWhatsAppSender().send()).rejects.toMatchObject({ retryable: false });
  });

  it('the template has nine variables, none at the start or end, and docs show the same text', () => {
    expect([...WHATSAPP_TEMPLATE_BODY.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(WHATSAPP_TEMPLATE_BODY).not.toMatch(/^\{\{|\}\}$/);
    expect(WHATSAPP_TEMPLATE_BODY.length).toBeLessThanOrEqual(1024);
    const docs = readFileSync(new URL('../../docs/whatsapp-reports.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    expect(docs).toContain(WHATSAPP_TEMPLATE_BODY);
  });

  it('configuration: off by default in production, complete settings required for "meta", no values in errors', () => {
    const env = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@h/shop', FRONTEND_URL: 'https://shop.test', SESSION_SECRET: 's'.repeat(40) };
    expect(loadConfig(env).whatsapp).toEqual({ provider: 'none' });
    expect(() => loadConfig({ ...env, WHATSAPP_PROVIDER: 'outbox' })).toThrow(/WHATSAPP_PROVIDER/);
    expect(() => loadConfig({ ...env, WHATSAPP_PROVIDER: 'meta' })).toThrow(/WHATSAPP_PHONE_NUMBER_ID[\s\S]*WHATSAPP_ACCESS_TOKEN/);
    expect(() => loadConfig({ ...env, WHATSAPP_PROVIDER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: 'has a space in the token' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('has a space') }),
    );
    expect(loadConfig({ ...env, WHATSAPP_PROVIDER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '1234567890', WHATSAPP_ACCESS_TOKEN: config.accessToken }).whatsapp).toEqual(config);
  });
});
