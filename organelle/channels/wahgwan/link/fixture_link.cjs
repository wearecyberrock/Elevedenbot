'use strict';
// TEST ONLY: the real Link class with a fake WhatsApp client and a canned AI reply.
// Prints each sendMessage as a JSON line so the Python end-to-end test can see it.
const {EventEmitter} = require('node:events');
const {Link} = require('./link.cjs');
class FakeClient extends EventEmitter {
  constructor() { super(); this.info = {wid: {user: '18765550100'}}; this.count = 0; }
  async initialize() {
    setTimeout(() => this.emit('ready'), 50);
    setTimeout(() => this.emit('wahgwan_record', {id: 'wamid-e2e', pn: '18765550000', body: 'How much is the mentorship?', type: 'chat',
      t: Math.floor(Date.now() / 1000), via: 'lid', fromMe: false, self: false, name: 'Dre'}), 300);
  }
  async destroy() {}
  async sendMessage(to, text) {
    process.stdout.write(JSON.stringify({sent: {to, text}}) + '\n');
    return {id: {_serialized: 'true_' + to + '_' + (++this.count)}};
  }
}
// Stands in for the Hermes pool: the profile request asks for JSON.
const hermes = {turn: async request => ({ok: true, text: request.system.includes('Return JSON') ? '{"interest":"mentorship"}' : 'It is USD 150 for four weeks. Want to start?'})};
new Link({socketPath: process.argv[2], stateDir: process.argv[3], toDataURL: async () => '', makeClient: () => new FakeClient(), hermes}).start();
