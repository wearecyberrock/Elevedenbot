const { Client } = require('ssh2');
const http = require('http');
const net = require('net');
const { exec } = require('child_process');

const LOCAL_PORT = 3001;
const REMOTE_PORT = 3000;
const REMOTE_HOST = '127.0.0.1';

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
}).connect({
  host: '179.236.72.118',
  port: 22,
  username: 'root',
  password: 'Shakirrussel21-'
});

function echo(msg) { console.log(msg); }
