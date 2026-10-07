// Trust the Windows certificate store in addition to Node's built-in CAs.
// Needed because antivirus HTTPS scanning (Avast Web/Mail Shield) re-signs HTTPS traffic with its own
// root certificate. Windows trusts it, Node doesn't, so every OpenAI call failed with "Connection error".
const tls = require('tls');
try {
  if (typeof tls.setDefaultCACertificates === 'function' && typeof tls.getCACertificates === 'function') {
    const merged = [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])];
    tls.setDefaultCACertificates(merged);
  }
} catch (e) {
  console.error('systemCA: could not load Windows certificates:', e.message);
}
