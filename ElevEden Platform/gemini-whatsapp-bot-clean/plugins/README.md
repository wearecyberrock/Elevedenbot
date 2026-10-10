# ElevEden Dynamic Plugin & Tool "Pot"

Drop any tool, open-source script, or integration into this `plugins/` directory.
The Plugin Manager (`pluginManager.js`) automatically scans and loads them without requiring server reboots.

## Plugin Structure
Each plugin can be either a single `.js` file or a subfolder with an `index.js`.
Export standard properties:

```javascript
module.exports = {
  id: "my-custom-tool",
  name: "My Custom Tool",
  description: "What this tool does",
  category: "utility | analysis | scraper | automation",
  
  // Resource Sharing Defaults (can be toggled in AI Nexus Hub)
  defaultPermissions: {
    shareWithBurmonte: false, // air-gapped by default
    shareMemory: false,
    useClientOpenAI: false,   // protects client billing
    useGeminiPool: true
  },

  // Called when the AI agent triggers this tool
  execute: async ({ input, context, llm, db }) => {
    return { success: true, result: "output from your tool" };
  }
};
```
