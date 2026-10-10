const fs = require('fs');
const path = require('path');

const PLUGINS_DIR = path.join(__dirname, 'plugins');
const CONFIG_FILE = path.join(__dirname, 'knowledge', 'multi_bot_config.json');

class PluginManager {
  constructor() {
    this.plugins = new Map();
    this.init();
  }

  init() {
    if (!fs.existsSync(PLUGINS_DIR)) {
      fs.mkdirSync(PLUGINS_DIR, { recursive: true });
    }
    this.scanPlugins();
  }

  scanPlugins() {
    try {
      const items = fs.readdirSync(PLUGINS_DIR);
      items.forEach(item => {
        if (item === 'README.md') return;
        const fullPath = path.join(PLUGINS_DIR, item);
        try {
          let mod = null;
          if (fs.statSync(fullPath).isDirectory()) {
            const entry = path.join(fullPath, 'index.js');
            if (fs.existsSync(entry)) mod = require(entry);
          } else if (item.endsWith('.js')) {
            mod = require(fullPath);
          }

          if (mod && mod.id) {
            this.plugins.set(mod.id, {
              ...mod,
              filePath: fullPath,
              loadedAt: new Date().toISOString()
            });
          }
        } catch(e) {
          console.error(`[PluginManager] Failed to load plugin ${item}:`, e.message);
        }
      });
    } catch(e) {
      console.error("[PluginManager] Scan error:", e.message);
    }
  }

  listPlugins() {
    return Array.from(this.plugins.values()).map(p => ({
      id: p.id,
      name: p.name || p.id,
      description: p.description || '',
      category: p.category || 'general',
      permissions: p.defaultPermissions || {}
    }));
  }

  getPlugin(id) {
    return this.plugins.get(id);
  }
}

module.exports = new PluginManager();
