const fs = require('fs');
let code = fs.readFileSync('index.js', 'utf8');

const target = `    // Removed hardcoded Deriv link interceptor - now handled natively by the LLM via playbook.md Stage 2
    (requires valid ID & 18+). Please let me know once you are done signing up.\`;
      guiLog(\`\\u26A1 Enforced Deriv link in early message for \${senderId}\`, '#25D366');
    }`;

code = code.replace(target, "    // Removed hardcoded Deriv link interceptor - now handled natively by the LLM via playbook.md Stage 2");
fs.writeFileSync('index.js', code);
console.log("Fixed syntax error.");
