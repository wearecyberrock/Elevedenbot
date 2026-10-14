'use strict';
/**
 * Official WhatsApp Business Platform (Cloud API) connection.
 *
 * Same events and methods InstanceService already uses for the WhatsApp Web (QR) client, so a
 * business bot can switch connection type without changing anything else:
 *   initialize() -> 'ready' | 'auth_failure'      sendMessage(chat, text)      destroy()
 *   receive(webhookBody) -> emits 'message' for each incoming customer text message
 *
 * Unlike the QR connection this is Meta's certified API: numbers are not at risk of being banned
 * for automation, messages arrive by signed webhook, and there is no browser to keep alive.
 * Secrets (access token, app secret) are passed in and never stored in the config.
 */
const crypto = require('crypto');
const { EventEmitter } = require('events');

const GRAPH = 'https://graph.facebook.com';

class CloudApiClient extends EventEmitter {
  constructor({ config, secrets, fetchImpl } = {}) {
    super();
    this.config = config;
    this.secrets = secrets || {};
    this.fetch = fetchImpl || globalThis.fetch;
    this.version = (config.connection && config.connection.apiVersion) || 'v21.0';
    this.phoneNumberId = config.connection && config.connection.phoneNumberId;
    this.ready = false;
    this.info = null;
  }
  get kind() { return 'cloud'; }
  async graph(path, options = {}) {
    const r = await this.fetch(`${GRAPH}/${this.version}/${path}`, {
      ...options,
      headers: { authorization: 'Bearer ' + this.secrets.accessToken, 'content-type': 'application/json', ...(options.headers || {}) }
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(body.error?.message || `WhatsApp Cloud API error ${r.status}`); e.status = r.status; e.code = body.error?.code; throw e; }
    return body;
  }
  async initialize() {
    if (!this.phoneNumberId || !this.secrets.accessToken) { this.emit('auth_failure', 'Add the Phone number ID and access token first'); return; }
    try {
      this.info = await this.graph(`${this.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`);
      this.ready = true;
      this.emit('ready');
    } catch (e) {
      this.emit('auth_failure', e.message);
    }
  }
  async requestPairingCode() { throw new Error('The official WhatsApp API does not use pairing codes or QR. It connects with your access token.'); }
  async destroy() { this.ready = false; this.removeAllListeners('message'); }
  // chat = "<number>@c.us" (same as the QR client) or a bare number
  async sendMessage(chat, text) {
    const to = String(chat).split('@')[0].replace(/\D/g, '');
    const body = { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: String(text).slice(0, 4096) } };
    const r = await this.graph(`${this.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify(body) });
    return { id: { _serialized: r.messages?.[0]?.id || '' } };
  }
  // Cloud API has no chat history endpoint; InstanceService treats this as "previous context unavailable".
  async getChatById() { throw new Error('Chat history is not available on the official API'); }

  /** Check Meta's X-Hub-Signature-256 header against the raw request body. */
  static verifySignature(rawBody, header, appSecret) {
    if (!appSecret || !header || !String(header).startsWith('sha256=')) return false;
    const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected), b = Buffer.from(String(header));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  /** Turn a webhook payload into the message events InstanceService already handles. */
  receive(payload) {
    let count = 0;
    for (const entry of payload?.entry || []) for (const change of entry.changes || []) {
      const value = change.value || {};
      if (value.metadata?.phone_number_id && this.phoneNumberId && value.metadata.phone_number_id !== this.phoneNumberId) continue;
      const names = Object.fromEntries((value.contacts || []).map(c => [c.wa_id, c.profile?.name || '']));
      for (const m of value.messages || []) {
        const text = m.type === 'text' ? m.text?.body : m.type === 'button' ? m.button?.text : m.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title) : '';
        const hasMedia = ['image', 'audio', 'video', 'document', 'sticker'].includes(m.type);
        if (!text && !hasMedia) continue;
        const from = m.from + '@c.us';
        this.emit('message', {
          id: { _serialized: m.id }, from, to: this.phoneNumberId, body: text || '', timestamp: Number(m.timestamp) || Math.floor(Date.now() / 1000),
          hasMedia, fromMe: false, isStatus: false, type: m.type,
          getContact: async () => ({ number: m.from, pushname: names[m.from] || '', name: names[m.from] || '' }),
          getChat: async () => { throw new Error('Chat history is not available on the official API'); }
        });
        count++;
      }
    }
    return count;
  }
}

module.exports = { CloudApiClient };
