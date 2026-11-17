// The bridge from OpenSEO's crawler (Node) to dom.py (Python's own HTML and XML parsers). See dom.py for why.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DOM_PY = fileURLToPath(new URL('../dom.py', import.meta.url));
const PYTHON = process.env.OPENSEO_PYTHON || 'python3';

/** Reads `text` as `html` or `xml` with dom.py and returns its JSON. Throws when dom.py refuses the text. */
export function readWithPython(mode, text) {
  const out = execFileSync(PYTHON, ['-I', '-S', DOM_PY, mode], {
    input: String(text ?? ''),
    maxBuffer: 512 * 1024 * 1024,
    timeout: 30_000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return JSON.parse(out.toString('utf8'));
}
