const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { ClientRegistry } = require('../modules/whatsapp/clientRegistry');

console.log('🧪 Starting Client Registry Acceptance Tests...\n');

const tempYaml = path.join(__dirname, 'temp_clients.yaml');
fs.writeFileSync(tempYaml, `system_limits:
  max_simultaneous_active_laptop: 2
  max_simultaneous_active_cloud: 5
  memory_threshold_mb_per_client: 450

clients:
  - id: "client_1"
    label: "Main Line"
    phone_alias: "18764094380"
    session_path: "sessions/client_1"
    assigned_bot: "burmonte"
    status: "active"
    human_takeover: false
`, 'utf8');

const registry = new ClientRegistry(tempYaml);

console.log('1️⃣ Testing List Clients...');
const list = registry.listClients();
assert.strictEqual(list.length, 1);
assert.strictEqual(list[0].id, 'client_1');
console.log('   ✅ List clients passed!\n');

console.log('2️⃣ Testing Laptop Active Cap...');
assert.strictEqual(registry.canStartNewClient(), true, '1 active out of 2 allowed should be true');
console.log('   ✅ Laptop active cap passed!\n');

console.log('3️⃣ Testing Add New Client...');
const newC = registry.addClient({ id: 'client_2', label: 'Support Line', phone_alias: '18768090451' });
assert.strictEqual(newC.id, 'client_2');
assert.strictEqual(registry.listClients().length, 2);
console.log('   ✅ Add client passed!\n');

console.log('4️⃣ Testing Human Takeover Toggle...');
const toggled = registry.toggleHumanTakeover('client_1');
assert.strictEqual(toggled, true);
assert.strictEqual(registry.getClient('client_1').human_takeover, true);
console.log('   ✅ Human takeover toggle passed!\n');

// Cleanup
try { fs.unlinkSync(tempYaml); } catch (_) {}

console.log('🎉 ALL CLIENT REGISTRY ACCEPTANCE TESTS PASSED!');
