const { Client } = require('ssh2');
const http = require('http');
const net = require('net');
const { exec } = require('child_process');

const LOCAL_PORT = 3001;
const REMOTE_PORT = 3000;
// The server address and login are NOT stored in this file. Set them in your own environment:
//   ELEVEDEN_VPS_HOST   server address
//   ELEVEDEN_VPS_USER   login name (default: root)
//   ELEVEDEN_SSH_KEY    path to your private key file (recommended)   OR   ELEVEDEN_SSH_PASSWORD
const REMOTE_HOST = '127.0.0.1';          // where the dashboard listens, as seen FROM the server
const VPS_HOST = process.env.ELEVEDEN_VPS_HOST || '';
if (!VPS_HOST) { console.error('Set ELEVEDEN_VPS_HOST (and ELEVEDEN_SSH_KEY) first. See docs/CLOUD_SECRETS.md'); process.exit(1); }

console.log('====================================================');
echo('   ELEVEDEN ONE-CLICK AUTO-AUTHENTICATING TUNNEL    ');
console.log('====================================================');
console.log('Authenticating with VPS securely in background...');

const sshClient = new Client();

sshClient.on('ready', () => {
  console.log('SSH connection established successfully!');

  // Create a local TCP proxy that forwards to remote port 3000
  const server = net.createServer((localSocket) => {
    sshClient.forwardOut(
      '127.0.0.1',
      localSocket.remotePort,
      REMOTE_HOST,
      REMOTE_PORT,
      (err, remoteStream) => {
        if (err) {
          console.error('Forwarding error:', err.message);
          localSocket.end();
          return;
        }
        localSocket.pipe(remoteStream).pipe(localSocket);
      }
    );
  });

  server.listen(LOCAL_PORT, '127.0.0.1', () => {
    const url = `http://localhost:${LOCAL_PORT}/login`;
    console.log(`\nEncrypted Tunnel Active!`);
    console.log(`URL: ${url}`);
    console.log(`Opening browser now...\n`);
    
    // Automatically open default browser
    exec(`start ${url}`);
    console.log('Leave this window open while using the dashboard.');
    console.log('Press Ctrl + C to close the tunnel.\n');
  });

  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.log(`Port ${LOCAL_PORT} already in use. Opening browser: http://localhost:${LOCAL_PORT}/login`);
      exec(`start http://localhost:${LOCAL_PORT}/login`);
    } else {
      console.error('Server error:', e.message);
    }
  });

}).on('error', (err) => {
  console.error('Authentication Error:', err.message);
})
.connect({
  host: VPS_HOST,
  port: 22,
  username: process.env.ELEVEDEN_VPS_USER || 'root',
  ...(process.env.ELEVEDEN_SSH_KEY ? { privateKey: require('fs').readFileSync(process.env.ELEVEDEN_SSH_KEY), passphrase: process.env.ELEVEDEN_SSH_KEY_PASSPHRASE } : { password: process.env.ELEVEDEN_SSH_PASSWORD })
});

function echo(msg) { console.log(msg); }
