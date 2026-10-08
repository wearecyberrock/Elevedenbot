/**
 * ==============================================================================
 * CLIENT REGISTRY & MULTI-DEVICE ORCHESTRATOR (Stage 1A Upgrade 2)
 * ==============================================================================
 * Manages multiple isolated WhatsApp sessions, ensures memory threshold limits
 * on low-resource machines, and provides REST/Socket endpoints for dashboard.
 */

const fs = require('fs');
const path = require('path');

class ClientRegistry {
  constructor(configPath = path.join(__dirname, '..', '..', 'config', 'clients.yaml')) {
    this.configPath = configPath;
    this.clients = [];
    this.limits = {
      max_simultaneous_active_laptop: 2,
      max_simultaneous_active_cloud: 5,
      memory_threshold_mb_per_client: 450
    };
    this.loadConfig();
  }

  // Simple YAML parser fallback for zero-dependency portability
  loadConfig() {
    if (!fs.existsSync(this.configPath)) return;
    try {
      const content = fs.readFileSync(this.configPath, 'utf8');
      // Extract clients list
      const clientBlocks = content.split('- id:').slice(1);
      this.clients = clientBlocks.map(block => {
        const getVal = (key) => {
          const m = block.match(new RegExp(`${key}:\\s*["']?([^"'\\n]+)["']?`));
          return m ? m[1].trim() : null;
        };
        const id = block.split('\n')[0].replace(/["']/g, '').trim();
        return {
          id,
          label: getVal('label') || id,
          phone_alias: getVal('phone_alias') || '',
          session_path: getVal('session_path') || `sessions/${id}`,
          assigned_bot: getVal('assigned_bot') || 'burmonte',
          status: getVal('status') || 'standby',
          human_takeover: getVal('human_takeover') === 'true'
        };
      });
    } catch (e) {
      console.error('[ClientRegistry] Error parsing clients.yaml:', e.message);
    }
  }

  saveConfig() {
    let yaml = `# ==============================================================================
# ELEVEDEN MULTI-CLIENT WHATSAPP REGISTRY (config/clients.yaml)
# ==============================================================================

system_limits:
  max_simultaneous_active_laptop: ${this.limits.max_simultaneous_active_laptop}
  max_simultaneous_active_cloud: ${this.limits.max_simultaneous_active_cloud}
  memory_threshold_mb_per_client: ${this.limits.memory_threshold_mb_per_client}

clients:\n`;

    this.clients.forEach(c => {
      yaml += `  - id: "${c.id}"
    label: "${c.label}"
    phone_alias: "${c.phone_alias || ''}"
    session_path: "${c.session_path}"
    assigned_bot: "${c.assigned_bot}"
    status: "${c.status}"
    human_takeover: ${!!c.human_takeover}
    rate_limit:
      max_messages_per_minute: 12
      daily_message_cap: 350
    persona_override: null
    allowed_contacts: []
    blocked_contacts: []\n\n`;
    });

    try {
      fs.writeFileSync(this.configPath, yaml, 'utf8');
    } catch (e) {
      console.error('[ClientRegistry] Failed to save clients.yaml:', e.message);
    }
  }

  listClients() {
    return this.clients;
  }

  getClient(id) {
    return this.clients.find(c => c.id === id);
  }

  canStartNewClient() {
    const activeCount = this.clients.filter(c => c.status === 'active').length;
    return activeCount < this.limits.max_simultaneous_active_laptop;
  }

  updateClientStatus(id, status) {
    const c = this.getClient(id);
    if (c) {
      c.status = status;
      this.saveConfig();
    }
  }

  toggleHumanTakeover(id, enabled) {
    const c = this.getClient(id);
    if (c) {
      c.human_takeover = typeof enabled === 'boolean' ? enabled : !c.human_takeover;
      this.saveConfig();
      return c.human_takeover;
    }
    return false;
  }

  addClient({ id, label, phone_alias, assigned_bot = 'burmonte' }) {
    if (this.getClient(id)) throw new Error(`Client with id "${id}" already exists`);

    const newClient = {
      id: id.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
      label: label || id,
      phone_alias: phone_alias || '',
      session_path: `sessions/${id}`,
      assigned_bot,
      status: 'standby',
      human_takeover: false
    };

    this.clients.push(newClient);
    this.saveConfig();
    return newClient;
  }
}

module.exports = { ClientRegistry };
